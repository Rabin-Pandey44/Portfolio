# Tree server

Stores the gift trees made at `/fundraise`: looks, messages and photos. It is a Cloudflare Worker (`worker.js`) with a D1 database.

## On this computer

    npm install
    cd .. && python3 share.py

`share.py` starts this server, the website and a temporary public link. Trees are kept in `server/.wrangler`.

## Online

The website is hosted on GitHub Pages, which can only serve files, so this server runs separately on Cloudflare:

1. `npx wrangler login`
2. `npx wrangler d1 create trees`, then put the id it prints in `wrangler.toml`
3. `npm run deploy`
4. Put the address it prints in `<meta name="tree-api" content="...">` in `fundraise/index.html`

## Tests

With `npm run dev` running: `node test.mjs http://127.0.0.1:8787` (makes and deletes trees, so use it only locally).
