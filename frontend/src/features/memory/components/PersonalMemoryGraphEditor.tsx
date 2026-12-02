/**
 * SAKSHAM NEURO-CARE — CAREGIVER PERSONAL MEMORY GRAPH EDITOR
 * Interactive visual curation tool for building verified relational memory connections:
 * Person -> Relationship -> Photograph -> Shared Event -> Familiar Voice/Song -> Favorite Activity
 * 100% Spark Free Plan compliant.
 */

import React, { useState, useEffect } from 'react';
import {
  Share2,
  Plus,
  Trash2,
  CheckCircle2,
  Sparkles,
  Music,
  Calendar,
  Coffee,
  Image as ImageIcon,
  User,
  ArrowRight,
  ShieldCheck,
  X,
  MapPin,
  Search,
  AlertTriangle,
  Volume2,
} from 'lucide-react';
import {
  MemoryNode,
  PersonalMemoryGraph,
  MemoryNodeType,
  MemoryEdgeType,
  MemoryEmotionalValence,
} from '../types/memoryGraph.types.js';
import { MemoryGraphService } from '../services/memoryGraphService.js';
import { useAccessibility } from '../../../context/AccessibilityContext.js';
import { useLanguage } from '../../../context/LanguageContext.js';
import { SpeechService } from '../../../services/speechService.js';
import {
  getMemoryGraphUi,
  getTranslatedMemoryNodeType,
} from '../utils/memoryUiTranslation.js';

interface PersonalMemoryGraphEditorProps {
  patientId?: string;
  isCaregiver?: boolean;
  className?: string;
}

export const PersonalMemoryGraphEditor: React.FC<PersonalMemoryGraphEditorProps> = ({
  patientId = 'default-patient',
  isCaregiver = true,
  className = '',
}) => {
  const { highContrast } = useAccessibility();
  const { t, language } = useLanguage();
  const graphUi = getMemoryGraphUi(language);

  const [graph, setGraph] = useState<PersonalMemoryGraph>(() =>
    MemoryGraphService.getGraph(patientId)
  );
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [showAddNodeModal, setShowAddNodeModal] = useState<boolean>(false);
  const [showAddEdgeModal, setShowAddEdgeModal] = useState<boolean>(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isNarrating, setIsNarrating] = useState<boolean>(false);

  // Form states for new node
  const [newNodeType, setNewNodeType] = useState<MemoryNodeType>('shared_event');
  const [newNodeLabel, setNewNodeLabel] = useState<string>('');
  const [newNodeDesc, setNewNodeDesc] = useState<string>('');
  const [newNodeValence, setNewNodeValence] = useState<MemoryEmotionalValence>('calming');
  const [newNodeCues, setNewNodeCues] = useState<string>('');

  // Form states for new edge
  const [edgeSourceId, setEdgeSourceId] = useState<string>('');
  const [edgeTargetId, setEdgeTargetId] = useState<string>('');
  const [edgeType, setEdgeType] = useState<MemoryEdgeType>('shared_moment');
  const [edgeDesc, setEdgeDesc] = useState<string>('');

  useEffect(() => {
    setGraph(MemoryGraphService.getGraph(patientId));
  }, [patientId]);

  useEffect(() => {
    return () => {
      SpeechService.stop();
    };
  }, []);

  useEffect(() => {
    SpeechService.stop();
    setIsNarrating(false);
  }, [selectedNodeId]);

  const refreshGraph = () => {
    setGraph(MemoryGraphService.getGraph(patientId));
  };

  const handleCreateNode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNodeLabel.trim()) return;

    const cueList = newNodeCues
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean);

    const newNode: MemoryNode = {
      id: `node_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      patientId,
      type: newNodeType,
      label: newNodeLabel.trim(),
      description: newNodeDesc.trim() || newNodeLabel.trim(),
      emotionalValence: newNodeValence,
      familiarPrompt: `This is your memory: ${newNodeLabel.trim()}.`,
      cues: cueList.length > 0 ? cueList : [newNodeLabel.trim()],
      caregiverApproved: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    MemoryGraphService.upsertNode(patientId, newNode);
    refreshGraph();
    setShowAddNodeModal(false);
    setNewNodeLabel('');
    setNewNodeDesc('');
    setNewNodeCues('');
  };

  const handleCreateEdge = (e: React.FormEvent) => {
    e.preventDefault();
    if (!edgeSourceId || !edgeTargetId || edgeSourceId === edgeTargetId) return;

    MemoryGraphService.addEdge(patientId, {
      patientId,
      sourceNodeId: edgeSourceId,
      targetNodeId: edgeTargetId,
      relationshipType: edgeType,
      description: edgeDesc.trim() || 'connected to',
      strength: 4,
      caregiverApproved: true,
    });

    refreshGraph();
    setShowAddEdgeModal(false);
    setEdgeDesc('');
  };

  const handleDeleteNode = (nodeId: string) => {
    MemoryGraphService.deleteNode(patientId, nodeId);
    if (selectedNodeId === nodeId) setSelectedNodeId(null);
    refreshGraph();
  };

  const getNodeIcon = (type: MemoryNodeType) => {
    switch (type) {
      case 'person':
        return <User className="w-4 h-4 text-rose-600" />;
      case 'shared_event':
        return <Calendar className="w-4 h-4 text-purple-600" />;
      case 'favorite_activity':
        return <Coffee className="w-4 h-4 text-amber-600" />;
      case 'voice_or_song':
        return <Music className="w-4 h-4 text-emerald-600" />;
      case 'photo':
        return <ImageIcon className="w-4 h-4 text-indigo-600" />;
      case 'place':
        return <MapPin className="w-4 h-4 text-blue-600" />;
      default:
        return <Sparkles className="w-4 h-4 text-purple-600" />;
    }
  };

  const selectedNode = graph.nodes.find((n) => n.id === selectedNodeId);
  const connectedEdges = graph.edges.filter(
    (e) => e.sourceNodeId === selectedNodeId || e.targetNodeId === selectedNodeId
  );

  const categories = [
    { id: 'all', label: graphUi.allAnchors },
    { id: 'person', label: graphUi.people },
    { id: 'place', label: graphUi.places },
    { id: 'shared_event', label: graphUi.events },
    { id: 'favorite_activity', label: graphUi.activities },
    { id: 'voice_or_song', label: graphUi.songs },
    { id: 'photo', label: graphUi.photos },
  ];

  const filteredNodes = graph.nodes.filter((node) => {
    const matchesCategory = selectedCategory === 'all' || node.type === selectedCategory;
    if (!matchesCategory) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    return (
      node.label.toLowerCase().includes(q) ||
      node.description.toLowerCase().includes(q) ||
      node.cues.some((c) => c.toLowerCase().includes(q))
    );
  });

  const duplicateNode =
    newNodeLabel.trim().length > 1
      ? graph.nodes.find(
          (n) => n.label.trim().toLowerCase() === newNodeLabel.trim().toLowerCase()
        )
      : null;

  return (
    <div
      className={`rounded-3xl border p-5 md:p-7 shadow-soft-purple transition ${
        highContrast
          ? 'bg-neutral-950 border-amber-400 text-white'
          : 'bg-white border-purple-100 text-slate-800'
      } ${className}`}
      data-testid="personal-memory-graph-editor"
    >
      {/* Header */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between pb-4 border-b border-purple-100 dark:border-slate-700 gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-purple-100 dark:bg-purple-950/60 flex items-center justify-center text-purple-700 dark:text-purple-300 shadow-2xs shrink-0">
            <Share2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-extrabold text-gray-900 dark:text-white flex flex-wrap items-center gap-2">
              <span>{t('memory.graph_title')}</span>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                <ShieldCheck className="w-3 h-3 shrink-0" />
                <span>{t('memory.graph_zero_hallucination')}</span>
              </span>
            </h3>
            <p className="text-xs text-purple-700 dark:text-purple-300 mt-0.5">
              {t('memory.graph_subtitle')}
            </p>
          </div>
        </div>

        {isCaregiver && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowAddNodeModal(true)}
              className="px-3.5 py-2 min-h-[42px] rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shadow-xs transition inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>{t('memory.graph_add_node')}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAddEdgeModal(true)}
              className="px-3.5 py-2 min-h-[42px] rounded-xl bg-purple-100 dark:bg-slate-800 hover:bg-purple-200 dark:hover:bg-slate-700 text-purple-900 dark:text-purple-200 border border-purple-200 dark:border-slate-700 font-bold text-xs transition inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              <span>{t('memory.graph_link_memories')}</span>
            </button>
          </div>
        )}
      </div>

      {/* Main Graph Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-5">
        {/* Left Column: All Memory Nodes (8 cols) */}
        <div className="lg:col-span-8 space-y-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
            <span className="text-xs font-bold text-gray-600">
              {filteredNodes.length} {graphUi.ofPrefix} {graph.nodes.length} {graphUi.verifiedAnchorsSuffix}
            </span>
            <span className="text-xs text-gray-500">
              {graph.edges.length} {graphUi.relationalLinksSuffix}
            </span>
          </div>

          {/* Search & Category Filter Chips */}
          <div className="space-y-2">
            <div className="relative">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={graphUi.searchPlaceholder}
                aria-label={graphUi.searchAria}
                className="w-full pl-9 pr-8 py-2 rounded-xl border border-purple-200 text-xs font-medium focus:ring-2 focus:ring-purple-300 focus:outline-hidden bg-white/90"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label={graphUi.clearSearchAria}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-0.5 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label={graphUi.catFilterAria}>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap transition cursor-pointer ${
                    selectedCategory === cat.id
                      ? 'bg-purple-600 text-white shadow-2xs'
                      : 'bg-purple-50 text-purple-700 hover:bg-purple-100 border border-purple-100'
                  }`}
                  role="tab"
                  aria-selected={selectedCategory === cat.id}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          {filteredNodes.length === 0 ? (
            <div className="p-8 text-center bg-purple-50/50 rounded-2xl border border-purple-100 text-xs text-gray-500">
              {graphUi.noMatch}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[460px] overflow-y-auto p-1">
              {filteredNodes.map((node) => {
                const isSelected = node.id === selectedNodeId;
                return (
                  <div
                    key={node.id}
                    onClick={() => setSelectedNodeId(node.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && setSelectedNodeId(node.id)}
                    className={`p-3.5 rounded-2xl border transition text-left cursor-pointer shadow-2xs flex flex-col justify-between ${
                      isSelected
                        ? 'border-purple-600 bg-purple-50/80 ring-2 ring-purple-200'
                        : highContrast
                        ? 'border-neutral-800 bg-neutral-900 hover:border-amber-400'
                        : 'border-purple-100 bg-white hover:border-purple-300'
                    }`}
                    data-testid={`memory-node-${node.id}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="p-1.5 rounded-lg bg-white shadow-2xs border border-gray-100">
                          {getNodeIcon(node.type)}
                        </div>
                        <span className="text-xs font-bold text-gray-900 dark:text-slate-100 leading-snug break-words">
                          {node.label}
                        </span>
                      </div>
                      {isCaregiver && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteNode(node.id);
                          }}
                          className="text-gray-400 hover:text-rose-600 p-2 min-h-[44px] min-w-[44px] inline-flex items-center justify-center transition cursor-pointer"
                          title={graphUi.deleteNodeTitle}
                          aria-label={`${graphUi.deleteAriaPrefix} ${node.label}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <p className="text-xs text-gray-600 line-clamp-2 mt-2 leading-relaxed">
                      {node.description}
                    </p>

                    <div className="flex items-center justify-between mt-3 pt-2 border-t border-gray-100/80 text-[10px]">
                      <span className="capitalize text-purple-700 font-semibold">
                        {getTranslatedMemoryNodeType(node.type, language)}
                      </span>
                      <span className="text-emerald-700 font-bold flex items-center gap-0.5">
                        <CheckCircle2 className="w-3 h-3" /> {graphUi.approved}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Column: Connection Inspector (4 cols) */}
        <div className="lg:col-span-4 bg-purple-50/60 rounded-2xl p-4 border border-purple-100 flex flex-col justify-between">
          <div>
            <h4 className="text-xs font-bold text-purple-950 uppercase tracking-wider mb-2">
              {graphUi.inspectorTitle}
            </h4>

            {selectedNode ? (
              <div className="space-y-3">
                <div className="bg-white p-3 rounded-xl border border-purple-100">
                  <div className="flex items-center gap-2 mb-1">
                    {getNodeIcon(selectedNode.type)}
                    <p className="text-xs font-extrabold text-gray-900">{selectedNode.label}</p>
                  </div>
                  <p className="text-xs text-gray-600 leading-relaxed">{selectedNode.description}</p>
                  {selectedNode.cues.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-2">
                      {selectedNode.cues.map((cue, idx) => (
                        <span
                          key={idx}
                          className="text-[10px] bg-purple-100 text-purple-800 px-2 py-0.5 rounded-full font-medium"
                        >
                          {cue}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="mt-3 pt-2 border-t border-purple-100">
                    <button
                      type="button"
                      onClick={() => {
                        if (isNarrating) {
                          SpeechService.stop();
                          setIsNarrating(false);
                        } else {
                          const promptToSpeak = selectedNode.familiarPrompt || selectedNode.description;
                          SpeechService.speak(
                            promptToSpeak,
                            () => setIsNarrating(true),
                            () => setIsNarrating(false),
                            SpeechService.getBCP47(language)
                          );
                        }
                      }}
                      className={`w-full py-2 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer shadow-2xs ${
                        isNarrating
                          ? 'bg-amber-100 text-amber-900 border border-amber-300'
                          : 'bg-purple-100 hover:bg-purple-200 text-purple-900 border border-purple-200'
                      }`}
                      aria-label={isNarrating ? graphUi.stopNarrationAria : graphUi.listenNarrationAria}
                    >
                      <Volume2 className={`w-3.5 h-3.5 ${isNarrating ? 'animate-pulse text-amber-700' : 'text-purple-700'}`} />
                      <span>{isNarrating ? graphUi.stopNarration : graphUi.listenNarration}</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="text-[11px] font-bold text-gray-700">
                    {graphUi.connectedRelationships} ({connectedEdges.length})
                  </span>
                  {connectedEdges.length === 0 ? (
                    <p className="text-xs text-gray-500 italic">{graphUi.noLinksYet}</p>
                  ) : (
                    connectedEdges.map((edge) => {
                      const otherNodeId =
                        edge.sourceNodeId === selectedNode.id ? edge.targetNodeId : edge.sourceNodeId;
                      const otherNode = graph.nodes.find((n) => n.id === otherNodeId);
                      return (
                        <div
                          key={edge.id}
                          className="bg-white p-2.5 rounded-xl border border-gray-100 text-xs shadow-2xs space-y-1"
                        >
                          <div className="flex items-center gap-1.5 text-purple-800 font-bold">
                            <ArrowRight className="w-3 h-3 text-purple-600" />
                            <span>{otherNode?.label || graphUi.linkedMemoryFallback}</span>
                          </div>
                          <p className="text-[11px] text-gray-600">{edge.description}</p>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            ) : (
              <p className="text-xs text-gray-500 italic pt-6 text-center">
                {graphUi.selectNodeHint}
              </p>
            )}
          </div>

          <div className="pt-4 border-t border-purple-100 text-[11px] text-purple-800 font-medium">
            {graphUi.caregiverReassurance}
          </div>
        </div>
      </div>

      {/* Modal: Add Memory Node */}
      {showAddNodeModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border-2 border-purple-200 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-purple-100">
              <h4 className="font-extrabold text-base text-gray-900">{graphUi.addNodeTitle}</h4>
              <button
                type="button"
                onClick={() => setShowAddNodeModal(false)}
                className="p-1.5 text-gray-400 hover:text-gray-600 rounded-full"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateNode} className="space-y-3">
              <div>
                <label className="text-xs font-bold text-gray-700">{graphUi.memoryTypeLabel}</label>
                <select
                  value={newNodeType}
                  onChange={(e) => setNewNodeType(e.target.value as MemoryNodeType)}
                  className="w-full mt-1 p-2.5 rounded-xl border border-purple-200 text-xs font-medium focus:ring-2 focus:ring-purple-300"
                >
                  <option value="shared_event">{graphUi.optSharedEvent}</option>
                  <option value="favorite_activity">{graphUi.optFavoriteActivity}</option>
                  <option value="voice_or_song">{graphUi.optSong}</option>
                  <option value="photo">{graphUi.optPhoto}</option>
                  <option value="place">{graphUi.optPlace}</option>
                  <option value="person">{graphUi.optPerson}</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-gray-700">{graphUi.titleNameLabel}</label>
                <input
                  type="text"
                  required
                  value={newNodeLabel}
                  onChange={(e) => setNewNodeLabel(e.target.value)}
                  placeholder={graphUi.titlePlaceholder}
                  className="w-full mt-1 p-2.5 rounded-xl border border-purple-200 text-xs font-medium focus:ring-2 focus:ring-purple-300"
                />
              </div>

              {duplicateNode && (
                <div
                  className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs flex flex-col gap-1.5"
                  role="alert"
                  data-testid="duplicate-memory-warning"
                >
                  <div className="flex items-center gap-1.5 font-bold">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>{graphUi.dupTitle}</span>
                  </div>
                  <p className="text-[11px] text-amber-800 leading-snug">
                    {graphUi.dupBodyTemplate.replace('{label}', duplicateNode.label)}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setEdgeSourceId(duplicateNode.id);
                      setShowAddNodeModal(false);
                      setShowAddEdgeModal(true);
                    }}
                    className="self-start text-[11px] font-bold text-purple-700 underline hover:text-purple-900 cursor-pointer"
                  >
                    {graphUi.linkExistingBtn}
                  </button>
                </div>
              )}

              <div>
                <label className="text-xs font-bold text-gray-700">{graphUi.calmDescLabel}</label>
                <textarea
                  rows={2}
                  required
                  value={newNodeDesc}
                  onChange={(e) => setNewNodeDesc(e.target.value)}
                  placeholder={graphUi.calmDescPlaceholder}
                  className="w-full mt-1 p-2.5 rounded-xl border border-purple-200 text-xs font-medium focus:ring-2 focus:ring-purple-300"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-gray-700">{graphUi.valenceLabel}</label>
                <select
                  value={newNodeValence}
                  onChange={(e) => setNewNodeValence(e.target.value as MemoryEmotionalValence)}
                  className="w-full mt-1 p-2.5 rounded-xl border border-purple-200 text-xs font-medium focus:ring-2 focus:ring-purple-300"
                >
                  <option value="calming">{graphUi.valCalming}</option>
                  <option value="joyful">{graphUi.valJoyful}</option>
                  <option value="grounding">{graphUi.valGrounding}</option>
                  <option value="neutral">{graphUi.valNeutral}</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-gray-700">{graphUi.cuesLabel}</label>
                <input
                  type="text"
                  value={newNodeCues}
                  onChange={(e) => setNewNodeCues(e.target.value)}
                  placeholder={graphUi.cuesPlaceholder}
                  className="w-full mt-1 p-2.5 rounded-xl border border-purple-200 text-xs font-medium focus:ring-2 focus:ring-purple-300"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddNodeModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-gray-600 hover:bg-gray-100"
                >
                  {graphUi.cancel}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-xs cursor-pointer"
                >
                  {graphUi.saveApprove}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add Relational Edge */}
      {showAddEdgeModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border-2 border-purple-200 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-purple-100">
              <h4 className="font-extrabold text-base text-gray-900">{graphUi.linkModalTitle}</h4>
              <button
                type="button"
                onClick={() => setShowAddEdgeModal(false)}
                className="p-1.5 text-gray-400 hover:text-gray-600 rounded-full"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateEdge} className="space-y-3">
              <div>
                <label className="text-xs font-bold text-gray-700">{graphUi.sourceLabel}</label>
                <select
                  required
                  value={edgeSourceId}
                  onChange={(e) => setEdgeSourceId(e.target.value)}
                  className="w-full mt-1 p-2.5 rounded-xl border border-purple-200 text-xs font-medium focus:ring-2 focus:ring-purple-300"
                >
                  <option value="">{graphUi.selectSource}</option>
                  {graph.nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.label} ({getTranslatedMemoryNodeType(n.type, language)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-gray-700">{graphUi.targetLabel}</label>
                <select
                  required
                  value={edgeTargetId}
                  onChange={(e) => setEdgeTargetId(e.target.value)}
                  className="w-full mt-1 p-2.5 rounded-xl border border-purple-200 text-xs font-medium focus:ring-2 focus:ring-purple-300"
                >
                  <option value="">{graphUi.selectTarget}</option>
                  {graph.nodes
                    .filter((n) => n.id !== edgeSourceId)
                    .map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.label} ({getTranslatedMemoryNodeType(n.type, language)})
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-gray-700">{graphUi.relTypeLabel}</label>
                <select
                  value={edgeType}
                  onChange={(e) => setEdgeType(e.target.value as MemoryEdgeType)}
                  className="w-full mt-1 p-2.5 rounded-xl border border-purple-200 text-xs font-medium focus:ring-2 focus:ring-purple-300"
                >
                  <option value="shared_moment">{graphUi.relShared}</option>
                  <option value="loves_listening_to">{graphUi.relLoves}</option>
                  <option value="enjoyed_together">{graphUi.relEnjoyed}</option>
                  <option value="photographed_with">{graphUi.relPhotographed}</option>
                  <option value="resided_at">{graphUi.relResided}</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-gray-700">{graphUi.relPhraseLabel}</label>
                <input
                  type="text"
                  required
                  value={edgeDesc}
                  onChange={(e) => setEdgeDesc(e.target.value)}
                  placeholder={graphUi.relPhrasePlaceholder}
                  className="w-full mt-1 p-2.5 rounded-xl border border-purple-200 text-xs font-medium focus:ring-2 focus:ring-purple-300"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddEdgeModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-gray-600 hover:bg-gray-100"
                >
                  {graphUi.cancel}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-xs cursor-pointer"
                >
                  {graphUi.createConnection}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
