/**
 * The studio of the game, as a model would write it: studio(bright), without its reflections, which the game never had
 * (docs/etude-camera-et-studio.md, paragraph 5), its lamps where the game has always had them, and a white rim light
 * from below that makes the steel balls shine. The page in dark: a dimmer ambient light, and a dark background.
 *
 *   studio(bright) {
 *     light(key, position: [5, 7, 6])
 *     light(fill, position: [-5, 3, -4])
 *     light(rim, position: [2, -6, 3], intensity: 1.18, color: #ffffff)
 *     ambient(intensity: 0.65)        (page in dark)
 *     reflections(0)
 *     background(#0f172a)             (page in dark)
 *   }
 */
export function gameStudio(dark = false) {
  return {
    studio: { preset: 'bright', reflections: 0, ...(dark ? { ambient: { intensity: 0.65 }, background: '#0f172a' } : {}) },
    lights: {
      key: { position: [5, 7, 6] },
      fill: { position: [-5, 3, -4] },
      rim: { position: [2, -6, 3], intensity: 1.18, color: '#ffffff' },
    },
  };
}
