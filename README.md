# Beta France field sales copilot

**Confidential.** Restricted to Beta France and Bartholdi Labs under mutual NDA.
This repository is private and must stay private: it carries client scope,
pricing structure and the proposal's own commitments.

Two things live here.

`requirements-graph` is the specification, and it executes. Every requirement
names a function, every function is exported by a layer allowed to do that work,
and every leaf carries assertions. `npm run gate` refuses to pass if any of that
breaks.

Everything else is the product that specification describes: a React handset
interface, a Node BFF, and a Postgres ledger, in one image.

The graph also reports **implementation readiness**, meaning how many declared
modules exist as files. Read it as an inventory and not as a score. Modules
existing is not the same as the product working, which is what the suites under
`validation` are for.

    ./validation/all.sh   every gate, in order
    npm run gate          the specification alone
    npm run typecheck     the product

## Running it

    docker compose up --build          # then http://localhost:8080

The image carries the interface and the API together and serves both from one
origin. Migrations run as the database owner in their own container; the
application connects as a role that cannot create, cannot delete evidence and
cannot bypass row level security, and it refuses to serve if it finds it can.

Dictation needs a recogniser. Set `ASR_URL` to one that accepts an audio upload
and returns `{ "text": ... }`. Without it the visit screen says so and takes
typed notes, because a copilot that invents a visit note is worse than one that
admits it could not hear.

## Build order

The graph's execution trace is the dependency order, so it is also the build
order. Identity before adapters, adapters before the client book, the book
before cadence. Follow it and nothing is ever built on something that does not
yet exist.
