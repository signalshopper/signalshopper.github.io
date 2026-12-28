this code was vibed, it's purpose was to demo and validate

life is short, art is long

## The front page's stylesheet

`index.html` takes its Tailwind classes from `assets/front-page.css`. GitHub Pages does not build, so that file is built here and committed.

Build it again after any change to the classes in `index.html`, and commit the result:

    npm run build:css

The command runs the Tailwind 3.4.17 command line through `npx`. It needs Node and, the first time, the network. It does not need `npm install`. Its settings are in `tailwind.front-page.config.js`.

`node --test tests/` fails if `index.html` uses a class that none of its stylesheets holds.

## What a script needs is published first

A browser may keep a script of this site for ten minutes, so after a publish it can run the older copy of one beside the newer copy of another. A script that imports a name the other copy does not give is refused whole. So a new name goes first in the script that gives it, and the script that uses it is published more than ten minutes later. A name to be taken out goes the other way round.

`tests/older-script.test.mjs` fails when a change holds both at once, and names the two files and the name.

## The icons, the share picture, and what a search engine is told

`favicon.ico`, the `assets/icon-*.png` files and `assets/share.png` are drawn by `.github/make-icons.mjs` from the logo's own shapes, and committed. To draw them again:

    node .github/make-icons.mjs

It needs Node and nothing else. `site.webmanifest` names the icons a phone's home screen takes.

`robots.txt` says what a search engine's reader may fetch, and `sitemap.xml` lists the pages for everybody. A page for signed-in people is kept out of search by `<meta name="robots" content="noindex">` in its own head, never by `robots.txt`: a reader must fetch a page to see that line.

A new page goes on one of the lists at the top of `tests/search-and-share.test.mjs`. `node --test tests/` fails until it does, and fails when a listed page lacks its title, its description or its canonical address, when the sitemap and the list differ, when a page carries a preview tag the test does not hold, when a line in the head of a page listed or held back keeps it from a search engine under any name, or when an icon file is not what the script draws.

A page for everybody whose words another open change is mending is held back from `sitemap.xml`: it is on the list `HELD_BACK`, and it is read as before. It goes back to the list `LISTED`, and into the sitemap, in the change after that mend.
