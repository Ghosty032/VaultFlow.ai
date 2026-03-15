"""
VaultFlow.ai — Prerequisite Graph Builder
Builds a directed concept graph using NetworkX, detects cycles,
and prepares edge data for storage and visualization.
"""
import networkx as nx


def build_graph(concepts: list[dict]) -> nx.DiGraph:
    """
    Build a directed prerequisite graph from extracted concepts.
    Nodes = concepts, Edges = prerequisite → dependent.
    """
    G = nx.DiGraph()

    # Add all concepts as nodes
    for c in concepts:
        name = c.get("concept", "")
        G.add_node(
            name,
            description=c.get("description", ""),
            pointers=c.get("pointers", []),
        )

    # Add edges: prerequisite → concept (A must come before B)
    for c in concepts:
        name = c.get("concept", "")
        for prereq in c.get("prerequisites", []):
            if prereq in G.nodes:
                G.add_edge(prereq, name)

    return G


def detect_cycles(G: nx.DiGraph) -> list[list[str]]:
    """Find all cycles in the graph. Returns a list of cycles (each is a list of node names)."""
    try:
        cycles = list(nx.simple_cycles(G))
        return cycles
    except nx.NetworkXError:
        return []


def break_cycles(G: nx.DiGraph) -> list[tuple[str, str]]:
    """
    Remove edges to break all cycles. Returns the list of removed edges.
    Strategy: remove the edge in each cycle whose target has the fewest prerequisites.
    """
    removed: list[tuple[str, str]] = []
    while True:
        try:
            cycle = nx.find_cycle(G, orientation="original")
            # cycle is a list of (u, v, direction) tuples
            # Remove the last edge in the cycle (typically the weakest link)
            u, v, _ = cycle[-1]
            G.remove_edge(u, v)
            removed.append((u, v))
        except nx.NetworkXNoCycle:
            break
    return removed


def topological_sort(G: nx.DiGraph) -> list[str]:
    """Return concepts in topological order (prerequisites first). Only works on DAGs."""
    if not nx.is_directed_acyclic_graph(G):
        return list(G.nodes)  # fallback: return unsorted
    return list(nx.topological_sort(G))


def get_graph_edges(G: nx.DiGraph) -> list[dict]:
    """Convert graph edges to a list of dicts for DB storage / API response."""
    edges = []
    for u, v in G.edges:
        edges.append({
            "source_concept": u,
            "target_concept": v,
        })
    return edges


def get_graph_data(G: nx.DiGraph) -> dict:
    """
    Return the full graph as a JSON-serializable dict for the frontend.
    Includes nodes with metadata, edges, topological order, and any cycles.
    """
    # Break cycles first
    removed_edges = break_cycles(G)
    topo_order = topological_sort(G)

    nodes = []
    for name in topo_order:
        data = G.nodes[name]
        nodes.append({
            "id": name,
            "description": data.get("description", ""),
            "pointers": data.get("pointers", []),
            "in_degree": G.in_degree(name),
            "out_degree": G.out_degree(name),
        })

    edges = get_graph_edges(G)

    return {
        "nodes": nodes,
        "edges": edges,
        "total_concepts": len(nodes),
        "total_edges": len(edges),
        "removed_circular_edges": [
            {"source": u, "target": v} for u, v in removed_edges
        ],
        "topological_order": topo_order,
    }
