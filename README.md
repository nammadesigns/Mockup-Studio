# Mockup Studio

Poster & laptop mockup generator. Node + Express backend, vanilla JS frontend (no build step).

## Run
    npm install
    npm start            # http://localhost:3000  (PORT=8080 npm start to change)

Requires Node 18+. Data is stored in ./data (created automatically).

## What's in it
- / landing page, /library.html (search, filters, favorites), /mockup.html?id= detail page
- /editor.html: mockup panel, uploads, layers, pan/zoom workspace, design artboard (drag to move, wheel to scale), Mockup/Info properties, undo/redo, autosave, export
- /dashboard.html: projects (rename/duplicate/delete/reopen), uploads, favorites, export history, account
- server.js API: auth (scrypt + signed cookie), projects, uploads and exports (sharp), favorites

## Design
One theme everywhere: white, ink (#141414) and Namma yellow (#F9B01A). Tokens live at the top of public/site.css.

## Adding a mockup
1. Put a 4:3 JPG with a blank (white) screen or paper in public/mockups/. tools/originals/ keeps the untouched source photos.
2. Add an entry to public/mockups/mockups.json.
   - q: four screen/poster corners (TL, TR, BR, BL) in a 2212x1659 reference space.
   - keep: polygons restored from the base photo (notches, laptop body in front of the screen).
   - bulge (optional): edge offsets in px for curved paper.

## Known limits
- Premium is a label only; billing is not implemented.
- No admin UI yet; mockups are configured in JSON.
- Storage is a JSON file + local disk. For production use Postgres/Supabase and R2/S3, behind HTTPS.
- PDF uploads are not supported yet.


## Mockup types and fields (mockups.json)

- `type`: `laptop`, `phone` (screen devices: reflection slider) or `poster`, `card` (paper: shadow slider). `cat` is the library category; labels live in `CATS` in `public/common.js`.
- `q`: four corners TL, TR, BR, BL in the 2212-wide reference space (independent of the JPG's resolution, so a higher-res photo with the same framing drops in).
- `keep`: polygons restored from the photo on top of the artwork (notch, Dynamic Island, rounded screen corners, a laptop base in front of the screen).
- `more`: extra surfaces that show the same artwork, e.g. `[{"q": [...]}]` for a second card.
- `mesh` + `meshv`: curved paper. `mesh` is rows of `[[xLeft,yLeft],[xRight,yRight]]`, `meshv` the 0..1 position of each row.
- `light`: `[r,g,b]` colour of the lit paper. Artwork is shaded by the photo's own shadows and colour cast.
- `defs`: default slider values when the mockup is picked, e.g. `{"shd":100}`.

`tools/fit_quad.py` and `tools/fit_mesh.py` are the helpers used to find corners and meshes from a photo. Source photos for the newest mockups are in `tools/originals/`.
