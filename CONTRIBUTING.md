# Contributing

Report a problem or an idea as a GitHub issue. For a photo that gives a wrong result, add the photo if you may share it,
the size of the board, and the version. Security problems go the way that [SECURITY.md](SECURITY.md) says.

## Change the code

1. Install Blood 0.0.26: `scripts/install_blood.sh ~/blood-0.0.26`, then add that folder to `PATH`.
   On Linux you also need `clang` and `lld`.
2. Make the change, with a test that fails without it. Tests are in the `*_tests.blood` files.
3. Run `blood check && blood test && blood lint`.
4. Check that the results did not get worse:

   ```sh
   blood build cglib_cli.main -o dist/cglib-tool
   scripts/get_photos.sh dist/photos
   node scripts/check_photos.cjs dist/cglib-tool dist/photos
   ```

5. Open a pull request. The same checks and some more run there.

`cglib` must stay without access to files, network or anything else outside.

## Make a release

1. Set the version in the three `package.blood` files, and the version and the date in `CHANGELOG.md`.
2. Push a tag such as `v0.1.0`. The release workflow runs all checks and makes a draft release.
3. Read the draft and publish it.

`scripts/build_release.sh 0.1.0 dist/photos` builds the same files on your computer. It also needs `musl-dev`.
