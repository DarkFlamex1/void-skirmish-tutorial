# Reference solutions

One file per exercise, base64 of the reference TypeScript. Base64 keeps the answers out of a
casual "view source" without pretending to be security — anyone who wants to decode one can,
and that is fine: the goal is only that the site never *shows* you an answer before your tests
pass.

Decode one by hand if you need to:

    node -e "console.log(Buffer.from(require('fs').readFileSync('learn/solutions/ship.b64','utf8'),'base64').toString())"

These files are load-bearing, not decoration. When a lesson links against a module you have not
written yet, the workbench links the reference instead and tells you so in a banner — so every
one of them must make its own suite green. `#/__selftest` is the harness that proves it.
