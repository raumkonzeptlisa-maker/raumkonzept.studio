import { denoise, Tracer, type TraceScene } from '@interior-studio/render/trace';

export type TraceJob =
  | { type: 'scene'; scene: TraceScene }
  | { type: 'rows'; from: number; to: number; pass: number }
  | {
      type: 'denoise';
      sum: Float32Array<ArrayBuffer>;
      width: number;
      height: number;
      passes: number;
    };
export type TraceAnswer = Float32Array<ArrayBuffer>;

let tracer: Tracer | undefined;

self.onmessage = ({ data }: MessageEvent<TraceJob>) => {
  if (data.type === 'scene') {
    tracer = new Tracer(data.scene);
    return;
  }
  const answer: TraceAnswer =
    data.type === 'rows'
      ? tracer!.rows(data.from, data.to, data.pass)
      : denoise(data.sum, data.width, data.height, data.passes);
  self.postMessage(answer, { transfer: [answer.buffer] });
};
