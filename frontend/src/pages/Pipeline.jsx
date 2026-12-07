import { useEffect, useState } from 'react';
import { api } from '../lib/api';

export function Pipeline() {
  const [pipelines, setPipelines] = useState([]);
  const [selectedPipelineId, setSelectedPipelineId] = useState(null);
  const [kanban, setKanban] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newPipelineName, setNewPipelineName] = useState('');

  useEffect(() => {
    loadPipelines();
  }, []);

  useEffect(() => {
    if (selectedPipelineId) {
      loadKanban(selectedPipelineId);
    }
  }, [selectedPipelineId]);

  const loadPipelines = async () => {
    try {
      const res = await api.getPipelines();
      setPipelines(res);
      if (res.length > 0 && !selectedPipelineId) {
        setSelectedPipelineId(res[0].id);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const loadKanban = async (pipelineId) => {
    setLoading(true);
    try {
      const res = await api.getPipelineKanban(pipelineId);
      setKanban(res);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleCreatePipeline = async (e) => {
    e.preventDefault();
    if (!newPipelineName.trim()) return;
    try {
      const res = await api.createPipeline({ name: newPipelineName, isDefault: pipelines.length === 0 });
      setPipelines([...pipelines, res]);
      setSelectedPipelineId(res.id);
      setNewPipelineName('');
      setShowCreateModal(false);
    } catch (e) {
      alert(e.message);
    }
  };

  const handleMoveEntry = async (entryId, targetStageId) => {
    try {
      await api.moveEntry(entryId, targetStageId);
      loadKanban(selectedPipelineId);
    } catch (e) {
      alert(e.message);
    }
  };

  if (pipelines.length === 0) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Pipeline de Ventas</h1>
          <p className="text-slate-500 dark:text-slate-400">No hay pipelines configurados</p>
        </div>
        <div className="bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-xl p-8 text-center">
          <button
            onClick={() => setShowCreateModal(true)}
            className="px-6 py-3 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-medium"
          >
            + Crear mi primer Pipeline
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Pipeline de Ventas</h1>
          <p className="text-slate-500 dark:text-slate-400">Gestiona tus oportunidades en kanban</p>
        </div>
        <div className="flex items-center gap-3">
          <select
            value={selectedPipelineId}
            onChange={(e) => setSelectedPipelineId(e.target.value)}
            className="px-4 py-2 bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-600 rounded-lg text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none"
          >
            {pipelines.map(p => (
              <option key={p.id} value={p.id}>{p.name} {p.isDefault && '(Por defecto)'}</option>
            ))}
          </select>
          <button
            onClick={() => setShowCreateModal(true)}
            className="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-medium"
          >
            + Nuevo Pipeline
          </button>
        </div>
      </div>

      {kanban && (
        <div className="overflow-x-auto pb-4">
          <div className="flex gap-4 min-w-max" style={{ minWidth: `${kanban.stages.length * 320}px` }}>
            {kanban.stages.map((stage) => (
              <div
                key={stage.id}
                className="flex-shrink-0 w-80 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-xl flex flex-col"
                style={{ borderTop: `4px solid ${stage.color}` }}
              >
                {/* Stage Header */}
                <div className="p-4 border-b border-slate-200 dark:border-slate-700">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="font-semibold text-slate-900 dark:text-white">{stage.name}</h3>
                    <span className="px-2 py-0.5 text-xs bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-full">
                      {stage.entries.length}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>Prob: {stage.probability}%</span>
                    {stage.isClosed && (
                      <span className={`px-1.5 py-0.5 rounded ${stage.isWon ? 'bg-green-900/30 text-green-400' : 'bg-red-900/30 text-red-400'}`}>
                        {stage.isWon ? 'Ganado' : 'Perdido'}
                      </span>
                    )}
                  </div>
                </div>

                {/* Stage Entries - Drop Zone */}
                <div
                  className="flex-1 overflow-y-auto p-2 space-y-3 min-h-[400px]"
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.currentTarget.classList.add('bg-slate-700/50');
                  }}
                  onDragLeave={(e) => {
                    e.currentTarget.classList.remove('bg-slate-700/50');
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.currentTarget.classList.remove('bg-slate-700/50');
                    const entryId = e.dataTransfer.getData('entryId');
                    if (entryId) {
                      handleMoveEntry(entryId, stage.id);
                    }
                  }}
                >
                  {stage.entries.length === 0 && (
                    <div className="text-center text-slate-500 py-8 text-sm">Sin oportunidades</div>
                  )}
                  {stage.entries.map((entry) => (
                    <div
                      key={entry.id}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('entryId', entry.id);
                        e.currentTarget.classList.add('opacity-50');
                      }}
                      onDragEnd={(e) => {
                        e.currentTarget.classList.remove('opacity-50');
                      }}
                      className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-lg p-3 hover:border-primary-500 cursor-grab active:cursor-grabbing transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-slate-900 dark:text-white truncate">
                            {entry.contact?.firstName} {entry.contact?.lastName || ''}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {entry.contact?.company || entry.contact?.email || 'Sin empresa'}
                          </p>
                        </div>
                      </div>
                      {entry.value && (
                        <p className="text-lg font-bold text-green-400 mb-1">
                          {new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: 0 }).format(entry.value)}
                        </p>
                      )}
                      {entry.expectedCloseDate && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Cierre: {new Date(entry.expectedCloseDate).toLocaleDateString('es-MX')}
                        </p>
                      )}
                    </div>
                  ))}
                </div>

                {/* Add entry button */}
                <button className="w-full px-4 py-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/80 dark:hover:bg-slate-700 border-t border-slate-200 dark:border-slate-700 transition-colors text-sm">
                  + Agregar oportunidad
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Create Pipeline Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" onClick={() => setShowCreateModal(false)}>
          <div className="bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-xl w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-4 border-b border-slate-200 dark:border-slate-700">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Nuevo Pipeline</h2>
              <button onClick={() => setShowCreateModal(false)} className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white">✕</button>
            </div>
            <form onSubmit={handleCreatePipeline} className="p-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Nombre del Pipeline</label>
                <input
                  type="text"
                  value={newPipelineName}
                  onChange={(e) => setNewPipelineName(e.target.value)}
                  required
                  className="w-full px-3 py-2 bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-600 rounded-lg text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none"
                  placeholder="ej. Pipeline Ventas Q1"
                />
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowCreateModal(false)} className="flex-1 px-4 py-2 bg-slate-100 dark:bg-slate-700 hover:bg-slate-600 text-slate-900 dark:text-white rounded-lg">
                  Cancelar
                </button>
                <button type="submit" className="flex-1 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg">
                  Crear
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}