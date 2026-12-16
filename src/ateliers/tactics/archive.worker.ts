import { collect, type Seed } from './archive';

// Position search stays off the main thread, including on modest laptops.
self.onmessage = ({ data }: MessageEvent<Seed[]>) => {
  self.postMessage(collect(data));
};
