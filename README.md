this code was vibed, it's purpose was to demo and validate

life is short, art is long

**What is being built next** is planned in the team's private workspace repository, in `plan/START-HERE.md`. A merge to `main` here publishes to signalshopper.com.

## The front page's stylesheet

`index.html` takes its Tailwind classes from `assets/front-page.css`. GitHub Pages does not build, so that file is built here and committed.

Build it again after any change to the classes in `index.html`, and commit the result:

    npm run build:css

The command runs the Tailwind 3.4.17 command line through `npx`. It needs Node and, the first time, the network. It does not need `npm install`. Its settings are in `tailwind.front-page.config.js`.

`node --test tests/` fails if `index.html` uses a class that none of its stylesheets holds.
