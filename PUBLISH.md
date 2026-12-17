# Publishing to npm

The CLI already installs with no registry step by Git coordinates:

```sh
npx github:lightgatehq/orioncli health
```

Publishing to the npm registry is optional and reserved for the package owner. It
adds one thing: the ability to run the CLI by its bare name,
`npx orioncli health`, without the `github:` prefix. Pick one of the two options
below and run the commands from the repository root.

Registry status at last check (2026-12-17): the bare name **`orioncli` is free**, and
**`@lightgatehq/orioncli` is unpublished** as well. The short name `orion` is
taken by an unrelated package, so it is not an option.

## Option A — bare `orioncli` (recommended)

Closest to a plain `npx orioncli`. No file changes: `package.json` already has
`"name": "orioncli"`.

```sh
npm login                      # as the account that will own `orioncli`
npm publish --access public    # from the repo root
```

Verify:

```sh
npm view orioncli version      # expect 0.3.0
npx --yes orioncli --version   # expect 0.3.0
```

## Option B — scoped `@lightgatehq/orioncli`

Use this if the package should live under the organization scope. A scoped name
needs the `@lightgatehq` org to exist on npm first (create it once at
<https://www.npmjs.com/org/create> or confirm membership).

1. Change the name in `package.json`:

   ```json
   "name": "@lightgatehq/orioncli",
   ```

2. Publish:

   ```sh
   npm login                      # as a member of the @lightgatehq org
   npm publish --access public    # --access public is required for scoped names
   ```

   Verify with `npm view @lightgatehq/orioncli version` (expect `0.3.0`). Note
   that `npx @lightgatehq/orioncli` works, but a bare `npx orioncli` does not —
   only Option A gives the unscoped command.

## Notes

- `--access public` is only strictly required for Option B (scoped packages
  default to restricted), but it is harmless and explicit in both.
- A given version can be published once. The first registry publish is `0.3.0`;
  any later change needs a fresh version (`npm version patch`), a new git tag, and
  a new release.
- The published tarball contains only `bin/`, `README.md`, and `LICENSE` (the
  `files` field). Tests, CI config, and this guide are not shipped.
