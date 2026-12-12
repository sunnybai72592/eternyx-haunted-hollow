/** Opt-in staging composition. No live endpoint, scheduler, or credit grant. */
import { buildOmniSubmission, createOmniVideoTransport, OMNI_MODEL, OMNI_PROVIDER } from "./ai-google-omni-video.ts";
import {
  createAIWorkerJobDispatcher,
  type AIWorkerJobDispatcherDependencies,
} from "./ai-worker-job-dispatcher.ts";
import {
  type AIWorkerOutputMaterializerDependencies,
} from "./ai-worker-output-materializer.ts";

export function composeStagedOmniVideo(
  config: Parameters<typeof createOmniVideoTransport>[0],
  dependencies: {
    submission: Omit<AIWorkerJobDispatcherDependencies["submission"], "provider" | "buildSubmission">;
    reconciliation: Omit<AIWorkerJobDispatcherDependencies["reconciliation"], "outputMaterializer">;
    materializer: Omit<AIWorkerOutputMaterializerDependencies, "downloadProviderOutput" | "maxBytes">;
  },
) {
  const { adapter, downloadProviderOutput } = createOmniVideoTransport(config);
  const dispatch = createAIWorkerJobDispatcher({
    submission: { ...dependencies.submission, provider: adapter, buildSubmission: buildOmniSubmission },
    reconciliation: {
      ...dependencies.reconciliation,
      outputMaterializer: {
        ...dependencies.materializer, maxBytes: config.maxOutputBytes, downloadProviderOutput,
      },
    },
  });
  return (job: Parameters<typeof dispatch>[0]) => {
    if (job.providerId !== OMNI_PROVIDER || job.modelId !== OMNI_MODEL) {
      throw new Error("Omni video requires a claimed job assigned to this exact provider and model");
    }
    return dispatch(job);
  };
}
