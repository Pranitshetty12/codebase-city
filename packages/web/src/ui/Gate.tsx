import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import type { Report } from '@codecity/api';
import { useReport } from '../lib/api.ts';
import { Loading, Problem } from './states.tsx';

/** Loads the report named in the address, or says why it could not. */
export function Gate({ children }: { children: (report: Report) => ReactNode }) {
  const { id = '' } = useParams();
  const report = useReport(id);
  if (report.state === 'loading') return <Loading />;
  if (report.state === 'error') {
    return (
      <Problem
        title={id === 'live' ? 'No traces have arrived yet' : 'This report could not be opened'}
        detail={id === 'live' ? 'Point an OpenTelemetry exporter at this machine with OTEL_EXPORTER_OTLP_PROTOCOL=http/json, then try again.' : report.message}
        action={<div className="flex gap-3"><button type="button" className="btn main" onClick={report.retry}>Try again</button><Link className="btn" to="/">Go to the start</Link></div>}
      />
    );
  }
  return <>{children(report.data)}</>;
}
