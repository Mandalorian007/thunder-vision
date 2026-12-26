// Makes one repo's map, then ends (started by maps-worker.mjs).
import { parentPort, workerData } from "node:worker_threads";
import { addRepo } from "holoscape/node";

await addRepo(workerData.repo, workerData.options);
parentPort?.postMessage("done");
