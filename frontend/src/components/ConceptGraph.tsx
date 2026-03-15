"use client";

import { useCallback, useMemo, useState } from "react";
import ReactFlow, {
  Background,
  Controls,
  MiniMap,
  Node,
  Edge,
  Position,
  MarkerType,
  useNodesState,
  useEdgesState,
} from "reactflow";
import "reactflow/dist/style.css";
import { X } from "lucide-react";

/* ---------- types ---------- */

interface GraphNode {
  id: string;
  description: string;
  pointers: string[];
  in_degree: number;
  out_degree: number;
}

interface GraphEdge {
  source_concept: string;
  target_concept: string;
}

interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
  total_concepts: number;
  total_edges: number;
  topological_order: string[];
}

interface ConceptGraphProps {
  graphData: GraphData;
}

/* ---------- layout helpers ---------- */

function layoutNodes(graphNodes: GraphNode[]): Node[] {
  const cols = Math.ceil(Math.sqrt(graphNodes.length));
  const spacingX = 280;
  const spacingY = 140;

  return graphNodes.map((gn, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);

    // Color by degree
    let bg = "#312e81"; // indigo-900
    if (gn.in_degree === 0) bg = "#065f46"; // emerald-800 (foundation)
    else if (gn.out_degree === 0) bg = "#7c2d12"; // orange-800 (terminal)

    return {
      id: gn.id,
      position: { x: col * spacingX, y: row * spacingY },
      data: {
        label: gn.id,
        description: gn.description,
        pointers: gn.pointers,
        inDegree: gn.in_degree,
        outDegree: gn.out_degree,
      },
      sourcePosition: Position.Right,
      targetPosition: Position.Left,
      style: {
        background: bg,
        color: "#e2e8f0",
        border: "1px solid rgba(255,255,255,0.15)",
        borderRadius: "12px",
        padding: "12px 16px",
        fontSize: "13px",
        fontWeight: 600,
        minWidth: "140px",
        textAlign: "center" as const,
        cursor: "pointer",
      },
    };
  });
}

function layoutEdges(graphEdges: GraphEdge[]): Edge[] {
  return graphEdges.map((ge, idx) => ({
    id: `e-${idx}`,
    source: ge.source_concept,
    target: ge.target_concept,
    animated: true,
    style: { stroke: "#6366f1", strokeWidth: 2 },
    markerEnd: {
      type: MarkerType.ArrowClosed,
      color: "#6366f1",
      width: 16,
      height: 16,
    },
  }));
}

/* ---------- component ---------- */

export default function ConceptGraph({ graphData }: ConceptGraphProps) {
  const initialNodes = useMemo(() => layoutNodes(graphData.nodes), [graphData.nodes]);
  const initialEdges = useMemo(() => layoutEdges(graphData.edges), [graphData.edges]);

  const [nodes, , onNodesChange] = useNodesState(initialNodes);
  const [edges, , onEdgesChange] = useEdgesState(initialEdges);
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);

  const onNodeClick = useCallback(
    (_: React.MouseEvent, node: Node) => {
      const gn = graphData.nodes.find((n) => n.id === node.id);
      setSelectedNode(gn || null);
    },
    [graphData.nodes]
  );

  return (
    <div className="relative w-full h-[500px] rounded-2xl overflow-hidden border border-white/10 bg-[#0d0d15]">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeClick={onNodeClick}
        fitView
        fitViewOptions={{ padding: 0.3 }}
        minZoom={0.3}
        maxZoom={2}
        proOptions={{ hideAttribution: true }}
      >
        <Background color="#1e1e3f" gap={20} />
        <Controls
          style={{
            background: "rgba(255,255,255,0.05)",
            borderRadius: "12px",
            border: "1px solid rgba(255,255,255,0.1)",
          }}
        />
        <MiniMap
          nodeColor={(n) => {
            if (n.data?.inDegree === 0) return "#10b981";
            if (n.data?.outDegree === 0) return "#f97316";
            return "#6366f1";
          }}
          style={{
            background: "#0d0d15",
            borderRadius: "12px",
            border: "1px solid rgba(255,255,255,0.1)",
          }}
        />
      </ReactFlow>

      {/* Legend */}
      <div className="absolute top-4 left-4 flex gap-3 text-xs">
        <div className="flex items-center gap-1.5 bg-black/60 px-3 py-1.5 rounded-full border border-white/10">
          <div className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
          <span className="text-gray-400">Foundation</span>
        </div>
        <div className="flex items-center gap-1.5 bg-black/60 px-3 py-1.5 rounded-full border border-white/10">
          <div className="w-2.5 h-2.5 rounded-full bg-indigo-500" />
          <span className="text-gray-400">Core</span>
        </div>
        <div className="flex items-center gap-1.5 bg-black/60 px-3 py-1.5 rounded-full border border-white/10">
          <div className="w-2.5 h-2.5 rounded-full bg-orange-500" />
          <span className="text-gray-400">Advanced</span>
        </div>
      </div>

      {/* Node detail panel */}
      {selectedNode && (
        <div className="absolute right-4 top-4 bottom-4 w-72 bg-[#12121f]/95 backdrop-blur-lg border border-white/10 rounded-2xl p-5 overflow-y-auto">
          <div className="flex items-start justify-between mb-4">
            <h3 className="text-lg font-bold text-white">{selectedNode.id}</h3>
            <button
              onClick={() => setSelectedNode(null)}
              className="p-1 hover:bg-white/10 rounded-lg transition-colors"
            >
              <X className="w-4 h-4 text-gray-400" />
            </button>
          </div>

          {selectedNode.description && (
            <p className="text-sm text-gray-400 mb-4">{selectedNode.description}</p>
          )}

          {selectedNode.pointers && selectedNode.pointers.length > 0 && (
            <div className="mb-4">
              <p className="text-xs text-gray-500 uppercase tracking-wider mb-2">Source Materials</p>
              <div className="space-y-1">
                {selectedNode.pointers.map((p, i) => (
                  <div
                    key={i}
                    className="text-xs text-indigo-400 font-mono bg-indigo-500/10 px-3 py-1.5 rounded-lg"
                  >
                    {p}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex gap-4 text-xs text-gray-500">
            <div>
              <span className="text-gray-400 font-bold">{selectedNode.in_degree}</span> prerequisites
            </div>
            <div>
              <span className="text-gray-400 font-bold">{selectedNode.out_degree}</span> dependents
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
