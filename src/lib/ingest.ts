import type { Message } from "grammy/types";
import type { Env } from "../env";
import { describeImage } from "./claude";
import type { Case, CaseItem, Client, Db } from "./db";
import { downloadFile, toBase64 } from "./telegram";

const WHISPER = "@cf/openai/whisper-large-v3-turbo";
const TEXT_TYPES = /^(text\/|application\/(json|xml|x-yaml|yaml|x-sh|sql))/;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"] as const;
type ImageType = (typeof IMAGE_TYPES)[number];
const MAX_TEXT_FILE = 512 * 1024;

export function forwardedFrom(msg: Message): string | undefined {
  const o = msg.forward_origin;
  if (!o) return undefined;
  switch (o.type) {
    case "user":
      return o.sender_user.username
        ? `@${o.sender_user.username}`
        : [o.sender_user.first_name, o.sender_user.last_name].filter(Boolean).join(" ");
    case "hidden_user":
      return o.sender_user_name;
    case "chat":
      return o.sender_chat.title ?? undefined;
    case "channel":
      return o.chat.title;
  }
}

/** Strips a leading #slug used for routing, so it doesn't end up in the case. */
function clean(text: string | undefined, client: Client) {
  return text?.replace(new RegExp(`(^|\\s)#${client.slug}\\b`, "i"), "$1").trim() || null;
}

/**
 * Adds one Telegram message to the client's open case.
 * Voice is transcribed, screenshots are described, text files are read.
 */
export async function ingestMessage(
  env: Env,
  db: Db,
  client: Client,
  msg: Message,
): Promise<{ case: Case; item: CaseItem["kind"]; costUsd: number }> {
  const kase = await db.ensureOpenCase(client.slug);
  const forward_from = forwardedFrom(msg) ?? null;
  const caption = clean(msg.caption ?? undefined, client);
  const keyBase = `cases/${kase.id}/${msg.message_id}`;
  let costUsd = 0;

  const add = (kind: CaseItem["kind"], text: string | null, r2_key: string | null = null, media_type: string | null = null) =>
    db.addItem(kase.id, { kind, text, r2_key, media_type, forward_from }).then(() => ({ case: kase, item: kind, costUsd }));

  const voice = msg.voice ?? msg.audio;
  if (voice) {
    const buf = await downloadFile(env, voice.file_id);
    const key = `${keyBase}.ogg`;
    await env.FILES.put(key, buf);
    const out = (await env.AI.run(WHISPER, { audio: toBase64(buf) })) as { text?: string };
    const transcript = out.text?.trim() || "(empty transcript)";
    return add(
      "voice",
      caption ? `${caption}\n\nTranscript: ${transcript}` : `Transcript: ${transcript}`,
      key,
      voice.mime_type ?? "audio/ogg",
    );
  }

  const photo = msg.photo?.at(-1);
  const imageDoc = msg.document && IMAGE_TYPES.includes(msg.document.mime_type as ImageType) ? msg.document : undefined;
  if (photo || imageDoc) {
    const fileId = (photo ?? imageDoc)!.file_id;
    const mediaType = (imageDoc?.mime_type as ImageType | undefined) ?? "image/jpeg";
    const buf = await downloadFile(env, fileId);
    const key = `${keyBase}.${mediaType.split("/")[1]}`;
    await env.FILES.put(key, buf, { httpMetadata: { contentType: mediaType } });
    const described = await describeImage(env, toBase64(buf), mediaType);
    costUsd += described.costUsd;
    return add("photo", [caption, `Screenshot: ${described.text}`].filter(Boolean).join("\n\n"), key, mediaType);
  }

  if (msg.document) {
    const d = msg.document;
    const buf = await downloadFile(env, d.file_id);
    const key = `${keyBase}-${d.file_name ?? "file"}`;
    await env.FILES.put(key, buf, { httpMetadata: { contentType: d.mime_type } });
    const isText = TEXT_TYPES.test(d.mime_type ?? "") || /\.(log|txt|md|json|csv|ya?ml|sql|env)$/i.test(d.file_name ?? "");
    const body =
      isText && buf.byteLength <= MAX_TEXT_FILE
        ? `File ${d.file_name}:\n\`\`\`\n${new TextDecoder().decode(buf)}\n\`\`\``
        : `File ${d.file_name ?? ""} (${d.mime_type ?? "unknown type"}, ${Math.round(buf.byteLength / 1024)} KB) stored, not read.`;
    return add("file", [caption, body].filter(Boolean).join("\n\n"), key, d.mime_type ?? null);
  }

  const text = clean(msg.text, client);
  if (!text) throw new Error("Nothing to add: send text, a voice note, a screenshot or a file.");
  return add(forward_from ? "forward" : "text", text);
}
