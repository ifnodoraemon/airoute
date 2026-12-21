import { useMemo } from 'react';
import { executeHarnessTool } from '../components/copilotHarness';
import {
  DIAGNOSTIC_DISPATCH,
  buildHarnessSystemPrompt,
  deriveActionsFromContent,
  matchDiagnosticIntent,
} from '../lib/copilotDiagnostics';

export default function useCopilotHarness({
  adminFetch, baseUrl, channels, isZh, keys, logs, modelRoutes, models, origin, prices, setCurrentTab,
  setViewMode, showToast, stats
}) {
  const toolContext = useMemo(() => ({
    channels, models, modelRoutes, logs, stats, keys, prices, origin, baseUrl,
    setCurrentTab, setViewMode, showToast, adminFetch, isZh,
  }), [channels, models, modelRoutes, logs, stats, keys, prices, origin, baseUrl, setCurrentTab, setViewMode, showToast, adminFetch, isZh]);

  const executeLocalHarnessDiagnostic = async (queryText) => {
    const intent = matchDiagnosticIntent(queryText);
    const handler = DIAGNOSTIC_DISPATCH[intent] || DIAGNOSTIC_DISPATCH.default;
    const step = await executeHarnessTool(handler.tool, handler.args, toolContext);
    return {
      trace: [step],
      text: handler.format(step.result, isZh, queryText),
    };
  };

  return {
    buildHarnessSystemPrompt: () => buildHarnessSystemPrompt(isZh),
    deriveActionsFromContent: (text = '') => deriveActionsFromContent(text, isZh),
    executeLocalHarnessDiagnostic,
    toolContext,
  };
}
