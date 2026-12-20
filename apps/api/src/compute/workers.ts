const BUILT = import.meta.url.endsWith('.js');

/** A worker's module: beside the bundle once built, in its feature's folder from source. */
const moduleOf = (folder: string, name: string) =>
  new URL(BUILT ? `./${name}.js` : `../modules/${folder}/${name}.ts`, import.meta.url);

/**
 * The code that runs outside the API's own thread, and all the compute runner will run: a job
 * names one of these and brings only data. Each is an entry in tsdown.config.ts too.
 */
export const WORKERS = {
  'codeMode.worker': moduleOf('apiTools', 'codeMode.worker'),
  'documentText.worker': moduleOf('assistant', 'documentText.worker'),
  'documents.worker': moduleOf('apiTools', 'documents.worker'),
};

export type WorkerName = keyof typeof WORKERS;

export const isWorkerName = (name: string): name is WorkerName => Object.hasOwn(WORKERS, name);
