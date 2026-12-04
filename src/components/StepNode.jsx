import { memo, useContext } from 'react';
import { Handle, Position } from '@xyflow/react';
import { getDef } from '../engine/actions.js';
import { FlowContext } from './FlowContext.js';

const STATUS_TEXT = { running: 'Running', success: 'Done', error: 'Failed', skipped: 'Skipped' };

function StepNode({ id, data, selected }) {
  const { statusMap, issuesByNode, order } = useContext(FlowContext);
  const def = getDef(data.kind);
  if (!def) return <div className="node has-error">Unknown step "{String(data.kind)}"</div>;

  const config = { ...def.defaults, ...data.config };
  const status = statusMap[id];
  const issues = issuesByNode[id] || [];
  const error = issues.find((i) => i.level === 'error');
  const warning = issues.find((i) => i.level === 'warning');
  const isTrigger = data.kind === 'trigger';
  const kicker = isTrigger ? 'Trigger' : order[id] ? `Step ${order[id]}` : 'Not connected';

  const className = [
    'node',
    `cat-${def.category}`,
    selected && 'is-selected',
    status && `st-${status}`,
    error && 'has-error',
    !error && warning && 'has-warning',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={className} style={{ '--node-color': def.color }}>
      {!isTrigger && <Handle type="target" position={Position.Top} className="handle" />}
      <div className="node-head">
        <span className="node-icon" aria-hidden="true">
          {def.icon}
        </span>
        <div className="node-titles">
          <div className="node-kicker">{kicker}</div>
          <div className="node-title">{data.label || def.label}</div>
        </div>
        {status && <span className={`node-status ns-${status}`}>{STATUS_TEXT[status]}</span>}
      </div>
      <div className="node-summary">{def.summary(config)}</div>
      {(error || warning) && (
        <div className={`node-issue ${error ? 'is-error' : 'is-warning'}`}>{(error || warning).message}</div>
      )}
      {data.kind === 'condition' ? (
        <>
          <div className="branch-labels">
            <span className="yes">Yes</span>
            <span className="no">No</span>
          </div>
          <Handle type="source" id="true" position={Position.Bottom} className="handle handle-yes" style={{ left: '28%' }} />
          <Handle type="source" id="false" position={Position.Bottom} className="handle handle-no" style={{ left: '72%' }} />
        </>
      ) : (
        <Handle type="source" position={Position.Bottom} className="handle" />
      )}
    </div>
  );
}

export default memo(StepNode);
