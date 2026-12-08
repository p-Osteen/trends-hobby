# trends-hobby

Unofficial wiki of Trends Hobby 1:64 die-cast releases: https://p-osteen.github.io/trends-hobby/

## Updating

Edit `data/releases.json` (photos go in `img/releases/<id>/`). Before every commit, a check runs on your computer:
it stops the commit if the data has a problem, and rebuilds card photos, link previews and share pages when needed.

Turn it on once per computer:

    git config core.hooksPath .githooks

Needs Node, and Python with Pillow (`pip install pillow`). Preview locally with `serve.bat`.
