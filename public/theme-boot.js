// Sets the picked theme before the first paint. Keys, ids and colours match src/app/state/theme.ts.
(function () {
  var themes = {
    groundsman: { board: false, color: '#0c141b' },
    whiteboard: { board: true, color: '#dfe4e8' },
    blackboard: { board: true, color: '#4a3122' },
    markerboard: { board: true, color: '#2d333b' },
  };
  var id = 'groundsman';
  var magnets = 'one';
  var cover = 'beside';
  var pitchLettering = 'hand';
  var lettering = 'hand';
  var shirts = 'one';
  var mow = 'stripes';
  try {
    var stored = localStorage.getItem('groundsman.theme');
    if (stored && Object.prototype.hasOwnProperty.call(themes, stored)) id = stored;
    if (localStorage.getItem('groundsman.magnets') === 'each') magnets = 'each';
    if (localStorage.getItem('groundsman.cover') === 'under') cover = 'under';
    if (localStorage.getItem('groundsman.pitchLettering') === 'plain') pitchLettering = 'plain';
    if (localStorage.getItem('groundsman.lettering') === 'plain') lettering = 'plain';
    var picked = localStorage.getItem('groundsman.shirts');
    if (picked === 'each' || picked === 'text') shirts = picked;
    if (localStorage.getItem('groundsman.mow') === 'checks') mow = 'checks';
  } catch (e) {
    // Storage is blocked: the default theme.
  }
  var root = document.documentElement;
  root.setAttribute('data-theme', id);
  if (themes[id].board) {
    root.setAttribute('data-board', '');
    root.setAttribute('data-magnets', magnets);
    if (magnets === 'each') root.setAttribute('data-cover', cover);
    root.setAttribute('data-pitch-lettering', pitchLettering);
    root.setAttribute('data-lettering', lettering);
  } else {
    root.setAttribute('data-magnets', shirts === 'each' ? 'each' : 'one');
    root.setAttribute('data-shirts', shirts);
    root.setAttribute('data-mow', mow);
  }
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', themes[id].color);
})();
