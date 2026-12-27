# Publishing to npm

The CLI also installs with no registry step by Git coordinates:

```sh
npx github:lightgatehq/orioncli health
```

On the npm registry the package is named `@lightgatehq/orioncli`. The command it
installs is `orioncli`. Publishing is reserved for members of the `@lightgatehq`
npm organization.

## Publish

Run from the repository root:

```sh
npm login        # as a member of the @lightgatehq organization
npm publish      # public access is set in package.json
```

Verify:

```sh
npm view @lightgatehq/orioncli version    # expect the version in package.json
npx --yes @lightgatehq/orioncli --version
```

A global install (`npm install -g @lightgatehq/orioncli`) provides the plain
`orioncli` command.

## Notes

- A given version can be published once. Any later change needs a fresh version
  (`npm version patch`), a new git tag, and a new release.
- The published tarball contains `package.json`, `bin/`, `README.md`, and
  `LICENSE`. Tests, CI config, and this guide are not shipped.
