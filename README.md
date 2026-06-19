# Khao's Email Rerouter Line Bot

This is a LINE bot for routing emails to LINE

This was a quick bot project made for my mother to notify her about school emails because she apparently doesn't know how to use Gmail properly.

## Why LINE?

Well, it's what my entire family and many other Thai people use.

## How to use it?

You need a Cloudflare account, a LINE OA with Messaging API turned on, a channel access token, and the user ID or group ID that'll receive the gold price notificaations.

Clone the repository and install deps:

```bash
git clone https://github.com/KhaoDoesDev/school-email-rerouter-bot
cd school-email-rerouter-bot
bun install
```

Log in to Cloudflare:

```bash
bunx wrangler login
```

Copy `.env.example` to `.env` and fill it in:

```bash
cp .env.example .env
```

Use a user id to message one account, or a group id if you invited the bot to a group. If you don't know the id then temporarily uncomment the webhook logging code in `src/index.ts`, set your webhook url to your deployed worker url, send the bot a message, and read the worker logs.

### Deploy

After your secrets are set, run:

```bash
bun run deploy --secrets-file .env
```

## License

MIT - have at it, it was quick anyways (copied from gold-notifier-bot).
