/** The music player: previous, play, next and volume. The songs come in a random order and their names are not shown. */
(function (Hoops) {
  'use strict';
  const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${d}"/></svg>`;
  const ICONS = {
    previous: icon('M6 5h2.2v14H6zM19 5.6v12.8a.8.8 0 0 1-1.25.66L9.2 12.66a.8.8 0 0 1 0-1.32l8.55-6.4A.8.8 0 0 1 19 5.6z'),
    next: icon('M15.8 5H18v14h-2.2zM5 5.6v12.8a.8.8 0 0 0 1.25.66l8.55-6.4a.8.8 0 0 0 0-1.32l-8.55-6.4A.8.8 0 0 0 5 5.6z'),
    play: icon('M7 4.9v14.2a.9.9 0 0 0 1.38.76l11-7.1a.9.9 0 0 0 0-1.52l-11-7.1A.9.9 0 0 0 7 4.9z'),
    pause: icon('M7.6 5h2.8a.6.6 0 0 1 .6.6v12.8a.6.6 0 0 1-.6.6H7.6a.6.6 0 0 1-.6-.6V5.6a.6.6 0 0 1 .6-.6zM13.6 5h2.8a.6.6 0 0 1 .6.6v12.8a.6.6 0 0 1-.6.6h-2.8a.6.6 0 0 1-.6-.6V5.6a.6.6 0 0 1 .6-.6z'),
    volume: icon('M4 9.6v4.8a.6.6 0 0 0 .6.6h3l4.4 3.9a.6.6 0 0 0 1-.45V5.55a.6.6 0 0 0-1-.45L7.6 9h-3a.6.6 0 0 0-.6.6zM15.6 8.3a.9.9 0 0 1 1.27.02 5.3 5.3 0 0 1 0 7.36.9.9 0 1 1-1.29-1.25 3.5 3.5 0 0 0 0-4.86.9.9 0 0 1 .02-1.27z'),
  };
  const OWN_KEYS = new Set([' ', 'Enter', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown']);

  class MusicPlayer {
    constructor(sound, root = document.getElementById('player-root')) {
      if (!root) return;
      if (!(Hoops.DATA.media.songs || []).length) { document.documentElement.style.setProperty('--bar', '0px'); return; } // no songs, no player, and no space kept for it
      this.sound = sound; this.root = root; this.pressedAt = Infinity;
      root.innerHTML = `
        <section class="mp" aria-label="Music">
          <button type="button" class="mp-icon mp-previous" aria-label="Previous song">${ICONS.previous}</button>
          <button type="button" class="mp-icon mp-toggle">${ICONS.play}${ICONS.pause}</button>
          <button type="button" class="mp-icon mp-next" aria-label="Next song">${ICONS.next}</button>
          <label class="mp-volume">${ICONS.volume}<input type="range" min="0" max="100" step="1" aria-label="Volume"></label>
        </section>`;
      const $ = (s) => root.querySelector(s);
      this.el = { previous: $('.mp-previous'), toggle: $('.mp-toggle'), next: $('.mp-next'), volume: $('.mp-volume input') };
      this.bind(); this.render();
    }

    bind() {
      const { sound, root, el } = this, click = (node, fn) => node.addEventListener('click', fn);
      // Remember when a press began: the press that unlocks the audio must not pause it again.
      for (const type of ['pointerdown', 'keydown']) root.addEventListener(type, (e) => { if (!e.repeat) this.pressedAt = e.timeStamp; }, true);
      click(el.toggle, () => sound.toggle(this.pressedAt));
      click(el.previous, () => sound.previous());
      click(el.next, () => sound.next());
      el.volume.addEventListener('input', () => { sound.settings.musicVolume = Number(el.volume.value); sound.apply(); });

      // Keys pressed on a control stay here. With focus anywhere else the player never sees them.
      root.addEventListener('keydown', (e) => { if (OWN_KEYS.has(e.key)) e.stopPropagation(); });
      // A mouse click should not leave a control focused, or Space would pause the music instead of shooting.
      root.addEventListener('click', (e) => { if (e.detail > 0) this.blur(); });
      el.volume.addEventListener('pointerup', () => this.blur());
      new MutationObserver(() => { if (root.classList.contains('in-game')) this.blur(); }).observe(root, { attributeFilter: ['class'] });

      sound.on('state', () => this.render());
    }

    blur() { if (this.root.contains(document.activeElement)) document.activeElement.blur(); }

    render() {
      const { sound, el, root } = this, { status, settings } = sound, on = status === 'playing' || status === 'loading';
      root.dataset.state = status;
      el.toggle.classList.toggle('is-on', on); el.toggle.setAttribute('aria-label', on ? 'Pause music' : 'Play music');
      if (Number(el.volume.value) !== settings.musicVolume) el.volume.value = settings.musicVolume;
      el.volume.style.setProperty('--level', `${settings.musicVolume}%`);
    }
  }
  Hoops.MusicPlayer = MusicPlayer;
})(window.Hoops);
