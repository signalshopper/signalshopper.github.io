// The front page's stylesheet, assets/front-page.css, is built from this file:
//
//   npm run build:css
//
// It holds the Tailwind classes index.html uses and nothing else. GitHub Pages does not build,
// so the built file is committed. Build it again after any change to the classes in index.html.
//
// This is Tailwind 3.4.17, the version the page's old script tag served, so the page looks as it did.
// The other tailwind.config.js beside this one belongs to the old React copy in src/ and is not used here.

// Only the class attributes are read, as the old script read them. Read whole, the page's own text and
// styles would add rules nothing uses, for words such as "fixed" and "transition".
const classesOf = (html) => [...html.matchAll(/\sclass="([^"]*)"/g)].flatMap((found) => found[1].split(/\s+/)).filter(Boolean);

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: {
    files: ['./index.html'],
    extract: { html: classesOf },
  },
  theme: {
    extend: {
      fontFamily: {
        'inter': ['Inter', 'sans-serif'],
        'ibm-plex': ['"IBM Plex Sans"', 'sans-serif'],
      },
      colors: {
        'primary': '#3B82F6', // Blue accent color
        'dark': '#111827',
        'dark-lighter': '#1F2937',
        'light-gray': '#F3F4F6',
      },
    },
  },
  plugins: [],
};
