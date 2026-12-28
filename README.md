# iHAVEM2 POS

Point of sale for a second-hand computer shop (Lao). Static site, no build step: deploy the folder as it is.

- `index.html`, `assets/app.css`, `assets/app.js`: the app
- `assets/vendor/`: supabase-js 2.45.4 (MIT), html5-qrcode 2.3.8 (Apache-2.0), heic2any 0.0.4 (MIT)
- `assets/fonts/`: Noto Sans Lao (OFL)
- `supabase/hardening.sql`: optional database hardening, run by hand in the Supabase SQL editor
- `supabase/access-rules.sql`: lets only approved users reach shop data; run it the same way

Data is stored in Supabase: table `docs` (products, stock, sales, pays, expenses, config) and table `profiles` (users).
The key in `assets/app.js` is the public anon key; row level security in the database is what protects the data.
