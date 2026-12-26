"""Preview each mission study in the existing portfolio shell."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil
import tempfile
from threading import Event, Thread

HERE = Path(__file__).resolve().parent
PUBLIC = HERE.parents[1] / 'index' / 'public'
STUDIES = ['atlas', 'gallery', 'patches']


def prepare(root, study):
    shutil.copytree(PUBLIC, root)
    folder = root / 'js' / 'scenes' / 'missions'
    folder.mkdir()
    for source in [*HERE.glob('*.js'), HERE / 'missions.css', HERE / 'textures']:
        (folder / source.name).symlink_to(source)
    index = root / 'index.html'
    index.write_text(index.read_text().replace('</head>', '''
  <link rel="stylesheet" href="/js/scenes/missions/missions.css">
  <script>if (!location.hash) history.replaceState(null, "", "#missions")</script>
</head>''').replace('<title>', f'<title>{study.title()} · '))
    registry = root / 'js' / 'registry.js'
    registry.rename(registry.with_name('original.js'))
    renderer = '2d' if study == 'patches' else 'three'
    registry.write_text(f"""import {{ experiences as original }} from './original.js';
export const experiences = [...original.slice(0, 2), {{
  id: 'missions', accessibleName: 'Missions I’ve worked on · {study.title()}',
  icon: original[2].icon, renderer: '{renderer}',
  load: () => import('./scenes/missions/{study}.js'),
}}];
""")


def main():
    with tempfile.TemporaryDirectory() as directory:
        servers = []
        for port, study in enumerate(STUDIES, 8001):
            root = Path(directory) / study
            prepare(root, study)
            handler = partial(SimpleHTTPRequestHandler, directory=root)
            servers.append(ThreadingHTTPServer(('0.0.0.0', port), handler))
        for server, study in zip(servers, STUDIES):
            print(f'{study}: http://localhost:{server.server_port}/', flush=True)
            Thread(target=server.serve_forever, daemon=True).start()
        try:
            # Keep the listeners alive even when launched without a terminal.
            Event().wait()
        except KeyboardInterrupt:
            for server in servers:
                server.shutdown()
                server.server_close()


if __name__ == '__main__':
    main()
