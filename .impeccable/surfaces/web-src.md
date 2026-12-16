---
version: 1
slug: "web-src"
primary_target: "web/src"
related_targets: []
---

Mode: operate. Owner-pinned palette: dark #0B132B ground, #1C2541 surface, #3A506B header/borders, #F4D6B0 text, #D97706 accent, #5BC0DE live; light #F7F5F0 ground, #FFFFFF surface, #CBD5E1 header/borders, #475569 secondary, #0B132B text, #B45309 accent, #0284C7 live (non-text) and #0369A1 live text; sign bar #0B132B in both themes.

## Direction contract

THESIS: Finding your way in an airport: dark signs with clear arrows tell you who you are, where you are and where you may go. Identity is your boarding group, the route is Team -> Board, every RLS decision is posted like a line on a departures board. It refuses the category default of a white SaaS Kanban with soft shadows and one indigo accent.

OWN-WORLD: Navy ground and surfaces, slate header tabs, sand text, amber wayfinding accent, cyan for live things; light theme is a warm paper hall under a dark sign bar. Barlow Condensed 500-700 for route, column headers, status words, counts and times; Source Sans 3 400-700 for reading; system monospace only for policy names and SQL. Square signage corners, dense tabular rhythm.

STORY: A visitor logs in as a demo user in one click, lands on a live board, sees other "people" working on it, tries a forbidden action, and understands what RLS did and why, without reading docs.

FIRST VIEWPORT: The board at 1440x900 as in board-dark.html: dark sign bar on top with route and identity chip, three 300px columns on the left with cards, a 380px right rail with the RLS panel departures line and the activity feed; primary actions in amber.

FORM: assigned direction, position 5 of 7, seed:f06f9f5f898f9099

FINISH: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
