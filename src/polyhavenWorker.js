/** Fetches a panorama of Poly Haven and makes a place of it, off the page: { url } → developPanorama(…), or { error }. */
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { developPanorama } from './polyhaven.js';

self.addEventListener('message', async ({ data: { url } }) => {
  try {
    // tens of megabytes that never change: the copy that the browser kept is as good
    const answer = await fetch(url, { cache: 'force-cache' });
    if (!answer.ok) throw new Error(`${answer.status} ${url}`);
    const place = developPanorama(new HDRLoader().parse(await answer.arrayBuffer()));
    self.postMessage(place, [place.seen.buffer, place.light.buffer]);
  } catch (err) {
    self.postMessage({ error: err.message });
  }
});
