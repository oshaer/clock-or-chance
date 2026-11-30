#!/bin/sh
# Build the page and publish it to the gh-pages branch, which GitHub Pages serves.
# Run from the project folder: npm run deploy
set -e

remote=$(git remote get-url origin)
commit=$(git rev-parse --short HEAD)

npm run build
touch dist/.nojekyll   # serve files as they are, with no Jekyll step

cd dist
rm -rf .git
git init -q -b gh-pages
git add -A
git -c user.name="$(git -C .. config user.name)" -c user.email="$(git -C .. config user.email)" \
  commit -q -m "Deploy $commit"
git push -q -f "$remote" gh-pages
rm -rf .git
echo "Published $commit to gh-pages."
