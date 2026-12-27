"""Preview the orbital atlas in the existing portfolio shell."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil
import tempfile

HERE = Path(__file__).resolve().parent
PUBLIC = HERE.parents[1] / 'index' / 'public'


def prepare(root):
    shutil.copytree(PUBLIC, root)
    folder = root / 'js' / 'scenes' / 'missions'
    folder.mkdir()
    for source in [*HERE.glob('*.js'), HERE / 'missions.css', HERE / 'textures']:
        (folder / source.name).symlink_to(source)
    index = root / 'index.html'
    index.write_text(index.read_text().replace('</head>', '''
  <link rel="stylesheet" href="/js/scenes/missions/missions.css">
  <script>if (!location.hash) history.replaceState(null, "", "#missions")</script>
</head>''').replace('<title>', '<title>Orbital Atlas · '))
    registry = root / 'js' / 'registry.js'
    registry.rename(registry.with_name('original.js'))
    registry.write_text("""import { experiences as original } from './original.js';
export const experiences = [...original.slice(0, 2), {
  id: 'missions', accessibleName: 'Missions I’ve worked on · Orbital atlas',
  icon: original[2].icon, renderer: 'three',
  load: () => import('./scenes/missions/atlas.js'),
}];
""")


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory) / 'atlas'
        prepare(root)
        handler = partial(SimpleHTTPRequestHandler, directory=root)
        with ThreadingHTTPServer(('0.0.0.0', 8001), handler) as server:
            print('Orbital atlas at http://localhost:8001/', flush=True)
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                pass
