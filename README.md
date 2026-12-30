# flux

Find the clothes in any photo, then see where to buy them.

1. Add a screenshot. flux finds every piece, even on several people.
2. Pick one piece, or tap **Find all**.
3. See the closest, cheapest, most expensive and another option, with a checked link and stock in your size.
4. Open the store, or save it to your bag and check out on the store's own page.

You can also chat: describe what you want, answer a few quick questions, then say "cheaper" or "longer".

## Try it on a computer

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:8787. The AI is a stand-in there, so it always "sees" the same pieces. The shop search and stock checks are real.

## How it works

| Part | What does it |
|---|---|
| Reads photos and chat | Cloudflare Workers AI (`worker/index.js`) |
| Searches by photo or words | Shopify's free product search. It covers stores that run on Shopify |
| Wider search, optional | Apify tools that read Google Lens and Google Shopping |
| Checks links, size and price | Opens the store page. Shopify stores share stock by size |
| Price history | Saved on the phone, for things in the bag. It starts the day you save them |
| Limits | Daily and monthly caps in `wrangler.jsonc`, so free plans cannot run over |

What the labels mean:

- **In stock for sure**: the store said your size was available when we checked.
- **Might be in stock**: the page works and is listed as in stock, but we could not check your size.
- **Check the store**: we could not tell.

Size, bag and address stay in the browser. flux never asks for a card number.

## Before it goes live

- Optional, for photo search, TikTok Shop, Shein, Amazon and Google Shopping (about 4 cents each): save a long random word with `npx wrangler secret put CONNECT_KEY`, then open `/api/connect?key=<that word>` once and allow flux on Apify. `APIFY_TOKEN` works too
- Keep Cloudflare on the free plan, or its AI can bill past the free daily amount.
- Write a privacy policy, and check the terms of the photo search and the right to show store logos.

## Files

- `public/` the phone app. Colors are at the top of `style.css`.
- `docs/stores.txt` the store list. Run `python3 docs/make-stores.py` after a change. Logos go in `public/logos/`.
- `worker/sales.js` past sales, each with a source.
- `test/` run with `npm test`.
