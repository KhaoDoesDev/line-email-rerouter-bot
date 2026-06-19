import PostalMime, { type Attachment } from "postal-mime";

const lineMessageLimit = 5000;

export default {
	async fetch(req, env) {
		const url = new URL(req.url);

		if (url.pathname.startsWith("/file/")) {
			return handleAttachmentRequest(req, url, env.EMAIL_ATTACHMENTS);
		}

		return new Response("school-email-rerouter-bot is running");
	},
	async email(message, env) {
		const domain = message.from.split("@").pop()?.toLowerCase();
		if (!domain) return;

		const allowedDomains = env.ALLOWED_DOMAINS.split(",").map((d) => d.trim().toLowerCase()).filter(Boolean);
		if (!allowedDomains.some((allowed) => domain === allowed || domain.endsWith(`.${allowed}`))) {
			return;
		}

		if (env.FORWARD) await message.forward(env.FORWARD);

		const parsedEmail = await PostalMime.parse(message.raw, {
			attachmentEncoding: "arraybuffer",
		});

		const attachmentMeta = await storeAttachments(env.EMAIL_ATTACHMENTS, parsedEmail.attachments);

		const body = parsedEmail.text;

		const attachmentLines = attachmentMeta.map((a, i) => {
			return `${i + 1}. ${a.filename || "unnamed"}\n\t${env.BASE_URL}/file/${encodeURIComponent(a.r2Key)}/${encodeURIComponent(a.filename || "unnamed")}`;
		}).join("\n");

		const lines = [
			`Subject: ${parsedEmail.subject || message.headers.get("subject") || "(no subject)"}`,
			"",
			body || "(empty body)",
		];

		if (attachmentMeta.length > 0) {
			lines.push("", "Attachments:", attachmentLines);
		}

		const lineText = lines.join("\n");

		const chunks = splitText(lineText, lineMessageLimit);

		for (const targetId of env.LINE_USER_ID.split(",").map((id) => id.trim()).filter(Boolean)) {
			for (let i = 0; i < chunks.length; i += 5) {
				const batch = chunks.slice(i, i + 5);
				const response = await fetch("https://api.line.me/v2/bot/message/push", {
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						"Authorization": `Bearer ${env.LINE_CHANNEL_ACCESS_TOKEN}`,
					},
					body: JSON.stringify({
						to: targetId,
						messages: batch.map((text) => ({ type: "text", text })),
					}),
				});

				if (!response.ok) {
					throw new Error(`LINE push failed: ${response.status} ${response.statusText} ${await response.text()}`);
				}
			}
		}
	},
} satisfies ExportedHandler<Env>;

async function storeAttachments(bucket: R2Bucket, attachments: Attachment[]) {
	const results = [];

	for (const attachment of attachments) {
		const contentSize = typeof attachment.content === "string"
			? attachment.content.length
			: attachment.content.byteLength;

		const filename = attachment.filename || `unnamed-${Date.now()}`;
		const key = crypto.randomUUID().replace(/-/g, "");

		const content = typeof attachment.content === "string"
			? new TextEncoder().encode(attachment.content)
			: new Uint8Array(attachment.content);

		await bucket.put(key, content, {
			httpMetadata: {
				contentType: attachment.mimeType,
			},
			customMetadata: {
				filename,
			},
		});

		results.push({
			filename,
			mimeType: attachment.mimeType,
			size: contentSize,
			r2Key: key,
		});
	}

	return results;
}

function splitText(text: string, maxLen: number) {
	if (text.length <= maxLen) return [text];

	const chunks: string[] = [];
	const lines = text.split("\n");
	let current = "";

	for (const line of lines) {
		if (current.length + line.length + 1 > maxLen && current.length > 0) {
			chunks.push(current);
			current = "";
		}
		if (current.length > 0) current += "\n";
		current += line;
	}

	if (current.length > 0) chunks.push(current);

	const result: string[] = [];
	for (const chunk of chunks) {
		if (chunk.length <= maxLen) {
			result.push(chunk);
		} else {
			for (let i = 0; i < chunk.length; i += maxLen) {
				result.push(chunk.slice(i, i + maxLen));
			}
		}
	}

	return result;
}

async function handleAttachmentRequest(req: Request, url: URL, bucket: R2Bucket) {
	const path = url.pathname.replace(/^\/file\//, "");
	const segments = path.split("/");
	const key = decodeURIComponent(segments[0] || "");
	const filename = decodeURIComponent(segments[1] || "");

	if (!key || key.includes("..") || !filename) {
		return new Response("Invalid attachment URL", { status: 400 });
	}

	const object = await bucket.get(key);

	if (!object) {
		return new Response("Attachment not found", { status: 404 });
	}

	if (object.customMetadata?.filename !== filename) {
		return new Response("Attachment not found", { status: 404 });
	}

	const headers = new Headers();
	object.writeHttpMetadata(headers);
	headers.set("etag", object.httpEtag);
	headers.set("cache-control", "public, max-age=31536000");

	return new Response(object.body, { headers });
}
