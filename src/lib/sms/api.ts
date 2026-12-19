import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";

function obj(data: unknown) {
  if (!data || typeof data !== "object") throw new Error("Invalid input.");
  return data as Record<string, unknown>;
}

export const fetchOverview = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { getOverview } = await import("./store.server");
    return getOverview(context.userId);
  });

export const saveFirebaseConfig = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(obj)
  .handler(async ({ context, data }) => {
    const { saveFirebase } = await import("./store.server");
    return saveFirebase(context.userId, {
      databaseUrl: String(data.databaseUrl ?? ""),
      projectId: String(data.projectId ?? ""),
      apiKey: String(data.apiKey ?? ""),
      appId: String(data.appId ?? ""),
      authDomain: String(data.authDomain ?? ""),
      idToken: String(data.idToken ?? ""),
      paymentRequestsPath: String(data.paymentRequestsPath ?? ""),
      walletPath: String(data.walletPath ?? ""),
      balanceField: String(data.balanceField ?? ""),
      mappingAcknowledged: data.mappingAcknowledged === true,
    });
  });

export const testFirebaseConfig = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { testFirebase } = await import("./store.server");
    return testFirebase(context.userId);
  });

export const disconnectFirebaseConfig = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { disconnectFirebase } = await import("./store.server");
    return disconnectFirebase(context.userId);
  });

export const skipFirebaseSetup = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { skipSetup } = await import("./store.server");
    return skipSetup(context.userId);
  });

export const setMonitoringEnabled = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(obj)
  .handler(async ({ context, data }) => {
    const { setMonitoring } = await import("./store.server");
    return setMonitoring(context.userId, data.enabled === true);
  });

export const fetchMessages = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(obj)
  .handler(async ({ context, data }) => {
    const { listMessages } = await import("./store.server");
    return listMessages(context.userId, {
      bucket: String(data.bucket ?? "all"),
      q: String(data.q ?? ""),
      from: String(data.from ?? ""),
      to: String(data.to ?? ""),
      sort: String(data.sort ?? "newest"),
      page: Number(data.page ?? 0),
    });
  });

export const ingestManual = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(obj)
  .handler(async ({ context, data }) => {
    const { ingestMessage } = await import("./store.server");
    return ingestMessage(context.userId, {
      sender: String(data.sender ?? ""),
      body: String(data.body ?? ""),
      receivedAt: String(data.receivedAt ?? ""),
      origin: "manual",
      queueEvidence: data.queueEvidence === true,
    });
  });

export const ingestSamples = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { loadSamples } = await import("./store.server");
    return loadSamples(context.userId);
  });

export const fetchTemplates = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { listTemplates } = await import("./store.server");
    return listTemplates(context.userId);
  });

export const saveTemplateFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(obj)
  .handler(async ({ context, data }) => {
    const { saveTemplate } = await import("./store.server");
    return saveTemplate(context.userId, data);
  });

export const deleteTemplateFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(obj)
  .handler(async ({ context, data }) => {
    const { deleteTemplate } = await import("./store.server");
    return deleteTemplate(context.userId, String(data.id ?? ""));
  });

export const duplicateTemplateFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(obj)
  .handler(async ({ context, data }) => {
    const { duplicateTemplate } = await import("./store.server");
    return duplicateTemplate(context.userId, String(data.id ?? ""));
  });

export const importTemplatesFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(obj)
  .handler(async ({ context, data }) => {
    const { importTemplates } = await import("./store.server");
    return importTemplates(context.userId, data.items);
  });

export const previewTemplateFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(obj)
  .handler(async ({ context, data }) => {
    const { previewTemplate } = await import("./store.server");
    const template = obj(data.template);
    const sample = obj(data.sample);
    return previewTemplate(context.userId, template, {
      sender: String(sample.sender ?? ""),
      body: String(sample.body ?? ""),
    });
  });

export const fetchRequests = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { listRequests } = await import("./store.server");
    return listRequests(context.userId);
  });

export const createRequestFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(obj)
  .handler(async ({ context, data }) => {
    const { createRequest } = await import("./store.server");
    return createRequest(context.userId, data);
  });

export const matchRequestFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(obj)
  .handler(async ({ context, data }) => {
    const { matchRequest } = await import("./store.server");
    return matchRequest(context.userId, String(data.id ?? ""));
  });

export const reviewRequestFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(obj)
  .handler(async ({ context, data }) => {
    const { reviewRequest } = await import("./store.server");
    return reviewRequest(context.userId, String(data.id ?? ""), String(data.action ?? ""), String(data.note ?? ""));
  });

export const fetchDevices = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { listDevices } = await import("./store.server");
    return listDevices(context.userId);
  });

export const createDeviceFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(obj)
  .handler(async ({ context, data }) => {
    const { createDevice } = await import("./store.server");
    return createDevice(context.userId, String(data.label ?? ""));
  });

export const setDeviceFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(obj)
  .handler(async ({ context, data }) => {
    const { setDevice } = await import("./store.server");
    const action = String(data.action ?? "");
    if (action !== "trust" && action !== "untrust" && action !== "revoke") {
      throw new Error("Unknown device action.");
    }
    return setDevice(context.userId, String(data.id ?? ""), action);
  });

export const fetchLogs = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(obj)
  .handler(async ({ context, data }) => {
    const { listLogs } = await import("./store.server");
    return listLogs(context.userId, Number(data.page ?? 0));
  });

export const fetchQueue = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { listQueue } = await import("./store.server");
    return listQueue(context.userId);
  });

export const retrySyncFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { retrySync } = await import("./store.server");
    return retrySync(context.userId);
  });
