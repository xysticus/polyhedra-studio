/**
 * The places that the code can put around the model (BACKGROUND::place): photographs taken all around, from Poly Haven
 * (public domain, CC0; the authors are thanked in public/credits.html). Each has two files in public/backgrounds/:
 *   <id>.webp  what one sees, through the AgX view transform of Blender, which keeps the light of a sky in 8 bits:
 *              the view shows it as it is, Blender turns it back into light (scripts/export_blend.py)
 *   <id>.hdr   what lights the model, small but with the true strength of the sun and of the lamps
 * Their exposures were set so that BACKGROUND::light = 1 suits every place.
 */
export const PLACES = {
  meadow: { name: 'Pré', title: 'Meadow 2', author: 'Sergej Majboroda', asset: 'meadow_2' },
  chapel: { name: 'Chapelle', title: 'Small Cathedral', author: 'Sergej Majboroda', asset: 'small_cathedral' },
  cave: { name: 'Grotte', title: 'Small Cave', author: 'Andreas Mischok', asset: 'small_cave' },
  greenhouse: { name: 'Serre', title: 'Abandoned Greenhouse', author: 'Andreas Mischok', asset: 'abandoned_greenhouse' },
  snow: { name: 'Chemin de neige', title: 'Snowy Forest Path 01', author: 'Oliksiy Yakovlyev', asset: 'snowy_forest_path_01' },
};

/** The table in a place: a round one with a clean edge, as one would carry there; in radii of the model. */
export const PLACE_TABLE = { radius: 1.9, thickness: 0.12 };

/**
 * What the Blender render needs of stageAtTime() for a model in this pose: in a place, a socle without a table stands on
 * the ground, which takes its shadow.
 */
export function stageFor(stage, pose) {
  const ground = pose?.mode === 'resting' && !pose.table;
  return stage.background && ground ? { ...stage, background: { ...stage.background, ground } } : stage;
}

/** Whether the program puts a place around the model. */
export const hasPlace = (program) => Boolean(program?.background?.place);
