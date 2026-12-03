import { fail, json } from '../../../../lib/server/auth';
import { isAdminAuthorized } from '../../../../lib/admin-auth';
import { databetConfig } from '../../../../lib/server/databet/config';
import { feedStatus } from '../../../../lib/server/databet/feed';
import { databetEnabled } from '../../../../lib/server/databet/view';

export const dynamic = 'force-dynamic';

/** Estado do feed DATA.BET no servidor (só admin): configuração, feeds e última leitura. */
export const GET = async () => {
  if (!isAdminAuthorized()) return fail('Sem sessão de admin.', 401);
  const c = databetConfig();
  return json({
    enabled: databetEnabled(),
    label: c.label,
    graphqlUrl: c.graphqlUrl,
    widgetsUrl: c.widgetsUrl,
    cdnBase: c.cdnBase,
    locale: c.locale,
    currency: c.currency,
    demo: c.demo,
    feeds: feedStatus(),
  });
};
