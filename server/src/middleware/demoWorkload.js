const { WorkspaceRequestError } = require("../utils/workspaceApi");

// Share one expensive-operation slot across the import and matching routes.
function demoWorkload(handler) {
  return async (req, res) => {
    const state = req.app.locals;
    if (!state.demoMode) return handler(req, res);
    if (state.demoWorkloadBusy) throw new WorkspaceRequestError(429, "Another demo operation is running. Try again shortly.");
    state.demoWorkloadBusy = true;
    try {
      return await handler(req, res);
    } finally {
      state.demoWorkloadBusy = false;
    }
  };
}

module.exports = demoWorkload;
