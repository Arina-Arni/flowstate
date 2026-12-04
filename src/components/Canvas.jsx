import { useCallback, useEffect, useMemo } from 'react';
import { Background, Controls, MiniMap, ReactFlow, useReactFlow } from '@xyflow/react';
import { getDef } from '../engine/actions.js';
import StepNode from './StepNode.jsx';

const nodeTypes = { step: StepNode };
const defaultEdgeOptions = { type: 'smoothstep', markerEnd: { type: 'arrowclosed' } };
const FIT = { padding: 0.25, maxZoom: 1 };

export const DRAG_TYPE = 'application/flowstate-step';

export default function Canvas({
  workflow,
  takenEdges,
  running,
  onNodesChange,
  onEdgesChange,
  onConnect,
  onDropStep,
  onNodeClick,
  onPaneClick,
}) {
  const { screenToFlowPosition, fitView } = useReactFlow();

  // Re-centre whenever another workflow is opened.
  useEffect(() => {
    const t = setTimeout(() => fitView(FIT), 60);
    return () => clearTimeout(t);
  }, [workflow.id, fitView]);

  const taken = useMemo(() => new Set(takenEdges), [takenEdges]);
  const edges = useMemo(
    () =>
      workflow.edges.map((e) =>
        taken.has(e.id) ? { ...e, className: `${e.className || ''} edge-taken`.trim(), animated: running } : e,
      ),
    [workflow.edges, taken, running],
  );

  const onDragOver = useCallback((e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  }, []);

  const onDrop = useCallback(
    (e) => {
      e.preventDefault();
      const kind = e.dataTransfer.getData(DRAG_TYPE);
      if (!kind || !getDef(kind)) return;
      const p = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      onDropStep(kind, { x: p.x - 120, y: p.y - 30 });
    },
    [screenToFlowPosition, onDropStep],
  );

  const isValidConnection = useCallback((c) => c.source !== c.target, []);

  return (
    <div className="canvas" onDragOver={onDragOver} onDrop={onDrop}>
      <ReactFlow
        nodes={workflow.nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onNodeClick={onNodeClick}
        onPaneClick={onPaneClick}
        isValidConnection={isValidConnection}
        defaultEdgeOptions={defaultEdgeOptions}
        deleteKeyCode={['Backspace', 'Delete']}
        fitView
        fitViewOptions={FIT}
        minZoom={0.3}
        maxZoom={1.6}
      >
        <Background gap={22} size={1.4} color="#d4d4e3" />
        <Controls showInteractive={false} position="bottom-left" />
        <MiniMap
          pannable
          zoomable
          position="bottom-right"
          style={{ width: 150, height: 100 }}
          nodeColor={(n) => getDef(n.data?.kind)?.color || '#999'}
          nodeStrokeWidth={2}
          maskColor="rgba(246,246,251,0.7)"
        />
      </ReactFlow>
      <div className="canvas-hint">
        Drag a step from the left · drag from a dot to connect · select + Delete to remove
      </div>
    </div>
  );
}
