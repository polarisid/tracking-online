import { useState, useEffect } from "react";
import DashboardCharts from "../components/DashboardCharts";
import StatCard from "../components/StatCard";
import HeaderComponent from "../components/HeaderComponent";
import PresentationMode from "../components/PresentationMode";
import ExecutiveSummary from "../components/ExecutiveSummary";
import FutureProjectionPanel from "../components/FutureProjectionPanel";
import styled from "styled-components";
import ToggleableComponent from "../components/ToggleableComponent";
import * as XLSX from "xlsx";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import Button from "@mui/material/Button";
import filters from "../utils/filters";
import { Calendar, momentLocalizer } from "react-big-calendar";
import moment from "moment";
import "moment/locale/pt-br";
import "react-big-calendar/lib/css/react-big-calendar.css";
import handleFileUpload from "../utils/fileUploader";
import { UploadButton } from "../components/UploadButton";
import useHomeContext from "../hooks/UseHomeContext";
import BasicTabs from "../components/BasicTabs";
import { supabase } from '../lib/supabaseClient';
import IntelligencePanel from "../components/IntelligencePanel";
import IndicatorsPanel from "../components/IndicatorsPanel";
import UserManagement from "../components/UserManagement";
import EmptyState from "../components/EmptyState";
import TrendCharts from "../components/TrendCharts";
import DataTable from "../components/DataTable";
import { computeWeeklyRtat } from "../utils/weeklyRtat";
import { getWeekAccumulated } from "../utils/ltpQuantityService";
import { buildInsights } from "../utils/insights";
import InsightsBar from "../components/InsightsBar";
import { getCleanSourceName } from "../utils/dataSource";
import { motion } from "framer-motion";
import { containerVariants } from "../components/ui/motion";
import SectionHeader from "../components/ui/SectionHeader";
import { Layers, AlertTriangle, AlertCircle, CheckCircle, Calendar as CalendarIcon, Truck, Route, Clock, X, Table2 } from "lucide-react";

import * as React from "react";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import { saveAs } from "file-saver";
import DownloadIcon from "@mui/icons-material/Download";


moment.locale("pt-br");

// Título do cabeçalho conforme a aba (índices = filhos do <BasicTabs>).
const TAB_TITLES = ["Visão Geral", "Análise", "Gráficos", "Calendário", "Inteligência", "Indicadores", "Usuários"];
const localizer = momentLocalizer(moment);

// A planilha da fonte já traz o nome como "Consumidor, Fulano de Tal" — redundante,
// já que a própria coluna se chama "Nome do Cliente". Limpa só o prefixo.
function cleanCustomerName(name) {
  return String(name || "").replace(/^\s*consumidor\s*,?\s*/i, "").trim();
}

// Mesma paleta de src/index.css (.ii-event/.ih-event/.sh-event) — usada nos
// chips clicáveis de filtro por Service Type do Calendário.
const CALENDAR_TYPE_META = [
  { key: "II", background: "#faf5ff", border: "#a855f7", text: "#6b21a8" },
  { key: "IH", background: "#eff6ff", border: "#3b82f6", text: "#1e40af" },
  { key: "SH", background: "#f0fdfa", border: "#14b8a6", text: "#115e59" },
];

// Chip de legenda de cor (fundo + borda) usado nas tabelas "Análise de Rota e
// LTP" — evita repetir o mesmo objeto de estilo 4x por tabela.
// Status de uma linha de planilha: a cor vem do CSS (index.css / theme-dark.css)
// e o selo escreve o status, pra não depender só da cor.
const ROW_STATUS_LABEL = { done: "Concluída", pending: "Pendente", route: "Em rota", exltp: "EX-LTP", ltp: "LTP" };
const rowClass = (status) => (status ? `row-status row-${status}` : undefined);
const RowTag = ({ status }) => (status ? <span className="row-tag">{ROW_STATUS_LABEL[status]}</span> : null);

function LegendDot({ background, border, label }) {
  return (
    <span className="flex items-center gap-1.5 text-xs text-slate-600">
      <span className="w-3 h-3 rounded-sm inline-block" style={{ background, border: `1px solid ${border}` }} />
      {label}
    </span>
  );
}

const CustomEvent = ({ event }) => {
  const handleCopy = (e) => {
    e.stopPropagation();
    navigator.clipboard.writeText(event.os);
    alert(`OS ${event.os} copiada com sucesso!`);
  };

  // O clique no ícone de copiar às vezes dispara um "arrastar" nativo do
  // navegador (mousedown + leve movimento antes do mouseup é o suficiente).
  // A própria react-big-calendar tenta tratar esse dragstart internamente
  // (handleDragStart) mesmo sem drag-and-drop habilitado nesta versão, e
  // quebra com "handleDragStart is not a function". select-none + bloquear
  // o dragstart aqui, antes dele borbulhar até o wrapper da lib, evita isso.
  const stopDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div className="flex items-center justify-between text-xs overflow-hidden select-none" draggable={false} onDragStart={stopDrag}>
      <span className="truncate pr-1 font-semibold">{event.title}</span>
      <div
        onClick={handleCopy}
        className="cursor-pointer flex items-center p-0.5 rounded hover:bg-white/30 text-white/90 hover:text-white transition-colors"
        title="Copiar OS"
        draggable={false}
        onDragStart={stopDrag}
      >
        <ContentCopyIcon sx={{ fontSize: 13 }} />
      </div>
    </div>
  );
};

const HomePage = ({ activeTab, onTabChange, onUploadPending }) => {
  const {
    setFile1,
    setFile2,
    data1,
    setData1,
    data2,
    setData2,
    combinedData,
    setCombinedData,
    visibleComponents,
    setVisibleComponents,
    combinedData_download,
    setCombinedData_download,
    dataSource,
    lastUpdated,
    comparisonMode,
    setComparisonMode,
    history,
    setHistory,
    activeRoutes,
    userRole
  } = useHomeContext();

  const hasData = combinedData.length > 1;
  const openSheetsCount = Object.values(visibleComponents || {}).filter(Boolean).length;

  // "Futuro": simulação what-if. Soma N dias ao aging (TAT, coluna 15) de TODAS
  // as OS pra ver quantas estariam em LTP/EX-LTP naquele dia, caso nada seja
  // atendido até lá. Tudo que é métrica deriva de simCombinedData; o histórico
  // NUNCA grava enquanto futureDays > 0 (ver effect de gravação abaixo).
  const [futureDays, setFutureDays] = useState(0);
  const simCombinedData = React.useMemo(() => {
    if (!futureDays || combinedData.length <= 1) return combinedData;
    return combinedData.map((row, i) => {
      if (i === 0) return row;
      const aging = Number(row[15]);
      if (!Number.isFinite(aging)) return row;
      const copy = row.slice();
      copy[15] = aging + futureDays;
      return copy;
    });
  }, [combinedData, futureDays]);

  const [presentationMode, setPresentationMode] = useState(false);

  const [events, setEvents] = useState([]);
  const [cityData] = useState({});

  // Filtros do Calendário — Service Type (chips clicáveis na legenda) e
  // Status (dropdown, valores extraídos dos próprios eventos carregados).
  const [calendarTypeFilter, setCalendarTypeFilter] = useState({ II: true, IH: true, SH: true });
  const [calendarStatusFilter, setCalendarStatusFilter] = useState("all");
  // Painel próprio pro "+N mais" — substitui o popup padrão da react-big-calendar
  // (que herda a largura estreita da célula do dia, cortando cidade/botão de
  // copiar) por um modal que agrupa os atendimentos por Reason.
  const [calendarDayDetail, setCalendarDayDetail] = useState(null); // { date, events }

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  const [activeOrderIdsSet, setActiveOrderIdsSet] = useState(new Set());
  const [inRouteOrders, setInRouteOrders] = useState([]);
  const [inRouteByStatus, setInRouteByStatus] = useState({ finalizadas: [], pendentes: [], a_fazer: [] });

  const [anchorEl, setAnchorEl] = React.useState(null);
  const open = Boolean(anchorEl);
  const handleClick = (event) => {
    setAnchorEl(event.currentTarget);
  };
  const handleClose = () => {
    setAnchorEl(null);
  };

  ///////////////////////////////
  const downloadExcel = (combinedData, fileName = "planilha.xlsx") => {
    // Cria uma nova planilha
    if (data2.length === 0) {
      alert("Não possui planilha Service Light na base!");
      return;
    }
    const worksheet = XLSX.utils.aoa_to_sheet(combinedData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Sheet1");

    // Converte a planilha para um blob
    const excelBuffer = XLSX.write(workbook, {
      bookType: "xlsx",
      type: "array",
    });
    const blob = new Blob([excelBuffer], { type: "application/octet-stream" });

    // Usa file-saver para baixar o arquivo
    saveAs(blob, fileName);
  };

  const selectSpecificColumns = (combinedData, columnsToShow) => {
    return combinedData.map((row) => {
      return columnsToShow.map((colIndex) => row[colIndex]);
    });
  };

  useEffect(() => {
    if (data1.length > 0) {
      const columnsToShow_complete_repair = [
        1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21,
        22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39,
        40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57,
        58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75,
        76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90, 91, 92, 93,
        94, 95, 96, 97, 98, 99, 100, 101, 102, 103, 104, 105, 106, 107, 108,
        109, 110, 111, 112, 113, 114, 115, 116, 117, 118, 119, 120, 121, 122,
        123, 124, 126, 133, 135, 142, 144, 150, 151, 152
      ];
      const columnsTo_Download = [
        1,2,9,12,14,15,16,24,25,34,37,44,45,46,55,59,61,63,66,70,72,75,79,81,84,88,90,93,97,99,102,106,108,111,115,117,120,124,126,133,135,142,144,150,151,152
      ];


      const data1SelectedCols = selectSpecificColumns(
        data1,
        columnsToShow_complete_repair
      );
      const data1SelectedCols_d = selectSpecificColumns(
        data1,
        columnsTo_Download
      );

      const headers = [
        data1[0][1],
        data1[0][2],  // Número da Ordem de Serviço
        "Nome do Cliente",
        "Cidade do Cliente",
        ...columnsTo_Download
          .slice(2)
          .map((index) => data1[0][index]),
      ];

      const headers_to_show = [
        data1[0][1], // Número da Ordem de Serviço
        "Nome do Cliente",
        "Cidade do Cliente",
        ...columnsToShow_complete_repair
          .slice(1)
          .map((index) => data1[0][index]),]

      const dataMapping = data2.slice(1).reduce((acc, row) => {
        acc[row[1]] = { nome: row[11], cidade: row[12] }; // Mapeando pelo número da ordem de serviço
        return acc;
      }, {});

      const combined = data1SelectedCols.slice(1).map((row, rowIndex) => {
        const orderId = data1[rowIndex + 1][1]; // Índice da coluna do número da ordem de serviço
        const additionalData = dataMapping[orderId] || {};
        const finalNome = cleanCustomerName(additionalData.nome || data1[rowIndex + 1][3] || "");
        const finalCidade = additionalData.cidade || data1[rowIndex + 1][4] || "";
        return [
          row[0], // Número da Ordem de Serviço
          finalNome,
          finalCidade,
          ...row.slice(1), // Outras colunas selecionadas
        ];
      });
      const combined_d = data1SelectedCols_d.slice(1).map((row, rowIndex) => {
        const orderId = data1[rowIndex + 1][1]; // Índice da coluna do número da ordem de serviço
        const additionalData = dataMapping[orderId] || {};
        const finalNome = additionalData.nome || data1[rowIndex + 1][3] || "";
        const finalCidade = additionalData.cidade || data1[rowIndex + 1][4] || "";
        return [
          row[0], // Número da Ordem de Serviço
          row[1],
          finalNome,
          finalCidade,
          ...row.slice(2), // Outras colunas selecionadas
        ];
      });
      if (combinedData.length > 0) {
        const formattedEvents = combinedData
          .slice(1)
          .filter((row) => {
            const filterValueAI = row[34]; // Índice da coluna AI
            const filterValueN = row[13]; // Índice da coluna N
            const validValuesAI = ["II", "IH", "SH"];
            const invalidValuesN = [
              "HP035",
              "HP080",
              "HP081",
              "HPZ20",
              "HL005",
            ];

            return (
              validValuesAI.includes(filterValueAI) &&
              !invalidValuesN.includes(filterValueN)
            );
          })
          .map((row) => {
            const dateStr = row[24]; // Usando o índice da coluna para a data (Y)
            const date = moment(dateStr, "DD/MM/YYYY").toDate(); // Converter para data usando moment
            const isValidDate = !isNaN(date);
            const startDate = isValidDate
              ? date
              : moment.utc(dateStr, "YYYY-MM-DD").toDate();

            // Adicionar os valores das colunas L e M da segunda planilha se disponível


            return {
              title: `${row[0]} - ${row[2]} - ${row[14]} - ${row[37]}`, // Usando o índice da coluna para o título (B) e adicionando as colunas L e M
              start: startDate,
              end: startDate,
              type: row[34], // Armazenar o tipo para usar no eventPropGetter
              status: row[8] || null, // Status bruto da OS (ex: "Engineer Assigned") — usado no filtro do calendário
              reason: row[14] || null, // Motivo (ex: "Repair in progress") — usado pra agrupar no painel do dia
              city: row[2] || null,
              os: row[0],
              allDay: true,
            };
          });

        setEvents(formattedEvents);
      } else {
        const formattedEvents = data1
          .slice(1)
          .filter((row) => {
            const filterValueAI = row[34]; // Índice da coluna AI
            const filterValueN = row[13]; // Índice da coluna N
            const validValuesAI = ["II", "IH", "SH"];
            const invalidValuesN = [
              "HP035",
              "HP080",
              "HP081",
              "HPZ20",
              "HL005",
            ];

            return (
              validValuesAI.includes(filterValueAI) &&
              !invalidValuesN.includes(filterValueN)
            );
          })
          .map((row) => {
            const dateStr = row[24]; // Usando o índice da coluna para a data (Y)
            const date = moment(dateStr, "DD/MM/YYYY").toDate(); // Converter para data usando moment

            const isValidDate = !isNaN(date);
            const startDate = isValidDate
              ? date
              : moment.utc(dateStr, "YYYY-MM-DD").toDate();

            // Adicionar os valores das colunas L e M da segunda planilha se disponível
            const cityInfo = cityData[row[2]] || {
              city: "",
              additionalInfo: "",
            };

            return {
              title: `${row[1]}  ${cityInfo.city ? ` - ${cityInfo.city}` : ""}${cityInfo.additionalInfo ? ` - ${cityInfo.additionalInfo}` : ""
                }`, // Usando o índice da coluna para o título (B) e adicionando as colunas L e M
              start: startDate,
              end: startDate,
              type: row[34], // Armazenar o tipo para usar no eventPropGetter
              status: row[8] || null,
              reason: row[14] || null,
              city: cityInfo.city || null,
              os: row[1],
              allDay: true,
            };
          });
        setEvents(formattedEvents);
      }
      setCombinedData_download([headers, ...combined_d]);
      setCombinedData([headers_to_show, ...combined]);

      const activeOrderIds = new Set();
      activeRoutes.forEach(route => {
        route.stops?.forEach(stop => {
          if (stop.serviceOrder) activeOrderIds.add(String(stop.serviceOrder).trim());
          if (stop.ascJobNumber) activeOrderIds.add(String(stop.ascJobNumber).trim());
        });
        route.serviceOrders?.forEach(order => {
          if (order.serviceOrderNumber) activeOrderIds.add(String(order.serviceOrderNumber).trim());
        });
      });

      const inRoute = data1.slice(1).filter((row) => {
        const orderId1 = String(row[1] || "").trim();
        const orderId2 = String(row[2] || "").trim();
        const isNotComplete = row[11] !== "ST035";
        return (activeOrderIds.has(orderId1) || activeOrderIds.has(orderId2)) && isNotComplete;
      });
      setInRouteOrders(inRoute);
      setActiveOrderIdsSet(activeOrderIds);

      // Montar mapa de IDs por status a partir da API
      const finalIds = new Set();
      const pendIds = new Set();
      const aFazerIds = new Set();

      activeRoutes.forEach(route => {
        route.finalizadas?.forEach(o => {
          if (o.serviceOrderNumber) finalIds.add(String(o.serviceOrderNumber).trim());
        });
        route.pendentes?.forEach(o => {
          if (o.serviceOrderNumber) pendIds.add(String(o.serviceOrderNumber).trim());
        });
        route.a_fazer?.forEach(o => {
          if (o.serviceOrderNumber) aFazerIds.add(String(o.serviceOrderNumber).trim());
        });
      });

      const classify = (row) => {
        const id = String(row[1] || row[2] || '').trim();
        if (finalIds.has(id)) return 'finalizadas';
        if (pendIds.has(id))  return 'pendentes';
        if (aFazerIds.has(id)) return 'a_fazer';
        return 'a_fazer'; // fallback: ordem em rota sem classificação = ainda a fazer
      };

      const statusGroups = { finalizadas: [], pendentes: [], a_fazer: [] };
      inRoute.forEach(row => {
        const group = classify(row);
        statusGroups[group].push(row);
      });
      setInRouteByStatus(statusGroups);

    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data1, data2, cityData, activeRoutes]);

  /////////////////////////////////

  const handleFileUpload_beta = (e, setFileFunction, setDataFunction) => {
    handleFileUpload(
      e,
      setFileFunction,
      setDataFunction,
      setLoading,
      setMessage
    );
  };

  const toggleVisibility = (id) => {
    setVisibleComponents((prevState) => ({
      ...prevState,
      [id]: !prevState[id],
    }));
  };

  const eventPropGetter = (event) => {
    let className = "";
    switch (event.type) {
      case "II":
        className = "ii-event";
        break;
      case "IH":
        className = "ih-event";
        break;
      case "SH":
        className = "sh-event";
        break;
      default:
        break;
    }
    return { className };
  };

  const columnsToShow = [0, 1, 2, 9, 14, 15, 24, 61, 37];
  const columnsToShow_FTF = [0, 1, 2, 9, 14, 15, 24, 34, 61, 37];

  const columnsToShow_RC = [0, 3, 1, 2, 9, 14, 15, 16, 61, 130, 131, 132];


  const columnsToShow_intoogle = [0, 1, 2, 9, 14, 15, 37, 22, 24, 61];
  const columnsToShow_complete_repair = [
    0, 1, 2, 9, 14, 15, 37, 22, 34, 24, 27,
  ];
  const columnsToShow_type_service = [0, 1, 2, 9, 14, 15, 37, 22, 34];
  // Colunas da tabela enriquecida: OS, Nome, Cidade, Modelo, Reason, LTP, Previsão, Peça, Garantia, Técnico (Rota)
  const columnsToShow_ltp_analysis = [1, 3, 4, 9, 14, 15, 24, 61, 37, 38];

  // ===== Métricas do dashboard — uma passada, memoizada =====
  // Antes: 31 varreduras + sorts do dataset inteiro recomputadas a CADA render
  // (cada tecla na busca, cada hover, cada toggle). Agora recomputa só quando os
  // dados (combinedData) ou o status de rota (inRouteByStatus) mudam.
  const dash = React.useMemo(() => {
    const rows = simCombinedData.slice(1);

    const parseDateVal = (val) => {
      if (val === null || val === undefined) return 0;
      const valStr = String(val).trim();
      if (!valStr || valStr === '00/00/0000' || valStr === 'null' || valStr === 'undefined') {
        return 0;
      }
      const num = Number(valStr);
      if (!isNaN(num) && num > 30000 && num < 60000) {
        return (num - 25569) * 86400 * 1000;
      }
      if (valStr.includes('/')) {
        const parts = valStr.split('/');
        if (parts.length === 3) {
          const day = parseInt(parts[0], 10);
          const month = parseInt(parts[1], 10) - 1;
          let year = parseInt(parts[2], 10);
          if (year < 100) year += 2000;
          return new Date(year, month, day).getTime();
        }
      }
      const t = Date.parse(valStr);
      return isNaN(t) ? 0 : t;
    };

    const getRowDate = (row) => {
      // Prioridade: agendamento (24), abertura (16), primeira visita (22), entrega (27)
      for (const idx of [24, 16, 22, 27]) {
        const val = row[idx];
        if (val && val !== '00/00/0000' && val !== 'null') {
          const t = parseDateVal(val);
          if (t > 0) return t;
        }
      }
      return 0;
    };

    const isRowMarked = (row) => {
      const os1 = String(row[0] || "").trim();
      const os2 = String(row[1] || "").trim();
      const os3 = String(row[2] || "").trim();
      const inSet = (set) => {
        if (!set || !Array.isArray(set)) return false;
        return set.some(r => {
          const id = String(r[1] || r[2] || '').trim();
          return id === os1 || id === os2 || id === os3;
        });
      };
      return inSet(inRouteByStatus.finalizadas) ||
             inSet(inRouteByStatus.pendentes) ||
             inSet(inRouteByStatus.a_fazer);
    };

    // Marcados (em rota) no topo, do maior aging; os demais, cronológico crescente.
    const sortData = (filteredData) => {
      return filteredData.sort((a, b) => {
        const markedA = isRowMarked(a);
        const markedB = isRowMarked(b);
        if (markedA && !markedB) return -1;
        if (!markedA && markedB) return 1;
        if (markedA && markedB) {
          const valA = Number(a[15]) || 0;
          const valB = Number(b[15]) || 0;
          return valB - valA;
        }
        const tA = getRowDate(a);
        const tB = getRowDate(b);
        if (tA === 0 && tB === 0) return 0;
        if (tA === 0) return 1;
        if (tB === 0) return -1;
        return tA - tB;
      });
    };

    return {
      planilha_LTP_IH_VD_LP: sortData(rows.filter(filters.filter_VD_LTP_LP)),
      planilha_EX_LTP_IH_VD_LP: sortData(rows.filter(filters.filter_VD_EX_LTP_LP)),
      planilha_LTP_IH_RAC_REF_LP: sortData(rows.filter(filters.filter_REF_RAC_LTP_LP)),
      planilha_EX_LTP_IH_RAC_REF_LP: sortData(rows.filter(filters.filter_REF_RAC_EX_LTP_LP)),
      planilha_LTP_IH_WSM_LP: sortData(rows.filter(filters.filter_WSM_LP_LTP)),
      filteredAndSortedData4: sortData(rows.filter(filters.filter_DA_noParts)),
      filteredAndSortedData5: sortData(rows.filter(filters.filter_allNext_LTP)),
      filteredAndSortedData6: sortData(rows.filter(filters.filter_isEffect_LP)),
      filteredAndSortedData9: sortData(rows.filter(filters.filter_CI_VD_LTP_LP)),
      filteredAndSortedData10: sortData(rows.filter(filters.filter_CI_MX_LTP_LP)),
      filteredAndSortedData11: sortData(rows.filter(filters.filter_Customer_outdated)),
      filteredAndSortedData12: sortData(rows.filter(filters.filter_repair_complete_outdated)),
      filteredAndSortedData13: sortData(rows.filter(filters.filter_near_isEffect_LP)),
      filteredAndSortedData14: sortData(rows.filter(filters.filter_next_isEffect_LP)),
      filteredAndSortedData15: sortData(rows.filter(filters.filter_potential_first_visit)),
      filteredAndSortedData16: sortData(rows.filter(filters.filter_agenda_today)),
      filteredAndSortedData17: sortData(rows.filter(filters.filter_agenda_tomorrow)),
      filteredAndSortedData7: sortData(rows.filter(filters.all_lp_vd)),
      filteredAndSortedData8: sortData(rows.filter(filters.all_lp_DA)),
      planilha_CI_Complete_LP: sortData(rows.filter(filters.filter_CI_COMPLETE_LP)),
      planilha_CI_Complete_OW_X09: sortData(rows.filter(filters.filter_CI_COMPLETE_OW_X09)),
      planilha_CI_Complete_OW_NOT_X09: sortData(rows.filter(filters.filter_CI_COMPLETE_OW_NOT_X09)),
      planilha_ALL_DA_OW: sortData(rows.filter(filters.all_DA_OW)),
      planilha_FTF: sortData(rows.filter(filters.filter_FTF)),
      planilha_LP_up_to_3_days: sortData(rows.filter(filters.filter_LP_up_to_3_days)),
      planilha_all_outdated_orders: sortData(rows.filter(filters.filter_all_outdated_orders)),
      planilha_all_DTV_LP: sortData(rows.filter(filters.all_lp_DTV)),
      planilha_FTF_Backlog_IH: rows.filter(filters.filter_FTF_Backlog_IH),
      midVar: rows.filter(filters.all_lp_vd),
      midVar2: rows.filter(filters.all_lp_DA),
      baseVD: rows.filter(filters.all_lp_AV).length,
    };
  }, [simCombinedData, inRouteByStatus]);

  // Projeção "Futuro": conta LTP/EX-LTP hoje e em cada dia até +N, somando os
  // dias ao aging de todas as OS (nada é atendido no intervalo). `series` traz o
  // total (LTP+EX) de cada dia pro mini gráfico do painel.
  const futureProjection = React.useMemo(() => {
    if (!futureDays || combinedData.length <= 1) return null;
    const rows = combinedData.slice(1);
    const tally = (d) => {
      const t = { ltpVd: 0, exVd: 0, ltpDa: 0, exDa: 0 };
      for (const r of rows) {
        let x = r;
        const aging = Number(r[15]);
        if (d && Number.isFinite(aging)) {
          x = r.slice();
          x[15] = aging + d;
        }
        if (filters.filter_VD_LTP_LP(x)) t.ltpVd++;
        if (filters.filter_VD_EX_LTP_LP(x)) t.exVd++;
        if (filters.filter_REF_RAC_LTP_LP(x) || filters.filter_WSM_LP_LTP(x)) t.ltpDa++;
        if (filters.filter_REF_RAC_EX_LTP_LP(x)) t.exDa++;
      }
      return t;
    };
    const days = [];
    for (let d = 0; d <= futureDays; d++) days.push(tally(d));
    const now = days[0];
    const future = days[futureDays];
    const target = new Date();
    target.setDate(target.getDate() + futureDays);
    return {
      days: futureDays,
      targetDate: target,
      now,
      future,
      series: days.map((t) => t.ltpVd + t.exVd + t.ltpDa + t.exDa),
      baseVD: rows.filter(filters.all_lp_AV).length,
      baseDA: rows.filter(filters.all_lp_DA).length,
    };
  }, [combinedData, futureDays]);

  const {
    planilha_LTP_IH_VD_LP, planilha_EX_LTP_IH_VD_LP, planilha_LTP_IH_RAC_REF_LP,
    planilha_EX_LTP_IH_RAC_REF_LP, planilha_LTP_IH_WSM_LP,
    filteredAndSortedData4, filteredAndSortedData5, filteredAndSortedData6,
    filteredAndSortedData9, filteredAndSortedData10, filteredAndSortedData11,
    filteredAndSortedData12, filteredAndSortedData13, filteredAndSortedData14,
    filteredAndSortedData15, filteredAndSortedData16, filteredAndSortedData17,
    filteredAndSortedData7, filteredAndSortedData8,
    planilha_CI_Complete_LP, planilha_CI_Complete_OW_X09, planilha_CI_Complete_OW_NOT_X09,
    planilha_ALL_DA_OW, planilha_FTF, planilha_LP_up_to_3_days,
    planilha_all_outdated_orders, planilha_all_DTV_LP, planilha_FTF_Backlog_IH,
    midVar, midVar2, baseVD,
  } = dash;

  const quantity_LP_up_to_3_days = planilha_LP_up_to_3_days.length;
  const quantity_all_outdated_orders = planilha_all_outdated_orders.length;
  const quantity_all_DTV_LP = planilha_all_DTV_LP.length;

  // RTAT real (abertura → conclusão) das OS concluídas nesta semana, por categoria.
  const weeklyRtat = React.useMemo(() => computeWeeklyRtat(combinedData), [combinedData]);

  // Qtty LTP acumulado da semana (VD/DA) — busca única aqui (não em cada componente
  // consumidor), pois BasicTabs desmonta/remonta a aba "Gráficos" a cada troca e um
  // fetch por componente refaria a consulta ao Supabase toda vez que a aba reabrisse.
  const [ltpAccumulated, setLtpAccumulated] = useState({ data: null, loading: true, error: null });
  useEffect(() => {
    let cancelled = false;
    setLtpAccumulated((prev) => ({ ...prev, loading: true, error: null }));
    getWeekAccumulated(getCleanSourceName(dataSource))
      .then((data) => { if (!cancelled) setLtpAccumulated({ data, loading: false, error: null }); })
      .catch((error) => { if (!cancelled) setLtpAccumulated({ data: null, loading: false, error }); });
    return () => { cancelled = true; };
  }, [dataSource]);

  // Mapa OS/AscJob → nome da rota (ex: "Rota Breno - Aracaju")
  const orderRouteMap = React.useMemo(() => {
    const map = {};
    if (!activeRoutes || !Array.isArray(activeRoutes)) return map;
    activeRoutes.forEach(route => {
      const routeName = route.name || 'Rota s/ nome';
      route.stops?.forEach(stop => {
        if (stop.serviceOrder) map[String(stop.serviceOrder).trim()] = routeName;
        if (stop.ascJobNumber) map[String(stop.ascJobNumber).trim()] = routeName;
      });
      route.serviceOrders?.forEach(order => {
        if (order.serviceOrderNumber) map[String(order.serviceOrderNumber).trim()] = routeName;
      });
      route.finalizadas?.forEach(o => {
        if (o.serviceOrderNumber) map[String(o.serviceOrderNumber).trim()] = routeName;
      });
      route.pendentes?.forEach(o => {
        if (o.serviceOrderNumber) map[String(o.serviceOrderNumber).trim()] = routeName;
      });
      route.a_fazer?.forEach(o => {
        if (o.serviceOrderNumber) map[String(o.serviceOrderNumber).trim()] = routeName;
      });
    });
    return map;
  }, [activeRoutes]);

  const ftfBacklogReasonCounts = planilha_FTF_Backlog_IH.reduce((acc, row) => {
    const reason = row[14] || "N/A";
    acc[reason] = (acc[reason] || 0) + 1;
    return acc;
  }, {});
  const ftfBacklogReasonEntries = Object.entries(ftfBacklogReasonCounts).sort((a, b) => b[1] - a[1]);
  const ftfBacklogMax = ftfBacklogReasonEntries.length > 0 ? ftfBacklogReasonEntries[0][1] : 1;


  const quantity_ALL_DA_OW = planilha_ALL_DA_OW.length;
  const quantity_FTF = planilha_FTF.length;
  const quantity_DA_noParts = filteredAndSortedData4.length;
  const quantity_LTP_VD = planilha_LTP_IH_VD_LP.length;
  const quantity_EX_LTP_VD = planilha_EX_LTP_IH_VD_LP.length;

  const quantity_LTP_RAC_REF = planilha_LTP_IH_RAC_REF_LP.length;
  const quantity_EX_LTP_RAC_REF = planilha_EX_LTP_IH_RAC_REF_LP.length;

  const quantity_LTP_WSM = planilha_LTP_IH_WSM_LP.length;
  const quantity_LTP_VD_CI = filteredAndSortedData9.length;
  const quantity_LTP_MX_CI = filteredAndSortedData10.length;
  const quantity_Oudated_IH = filteredAndSortedData11.length;
  const quantity_Oudated_Repair_complete_IH = filteredAndSortedData12.length;
  const quantity_POTENTIAL_first_visit = filteredAndSortedData15.length;
  const quantity_agenda_today = filteredAndSortedData16.length;
  const quantity_agenda_tomorrow = filteredAndSortedData17.length;
  const quantityDa = filteredAndSortedData8.length;

  const matches = filteredAndSortedData7.length;
  const sum = midVar.reduce((acc, row) => acc + parseFloat(row[15]) || 0, 0);
  const average = matches > 0 ? sum / matches : 0;

  const matches2 = filteredAndSortedData8.length;
  const sum2 = midVar2.reduce((acc, row) => acc + parseFloat(row[15]) || 0, 0);
  const average2 = matches2 > 0 ? sum2 / matches2 : 0;

  // Status do RTAT (reaproveitado no StatCard e no gráfico RTAT de DashboardCharts,
  // para os dois concordarem sobre o que é "alto"/"médio"/"normal")
  const rtatVdStatus = average.toFixed(2) > 3.8 ? "high" : (average.toFixed(2) > 3 ? "mid" : "normal");
  const rtatDaStatus = average2.toFixed(2) > 4.5 ? "high" : (average2.toFixed(2) > 3.8 ? "mid" : "normal");

  // Base totals for percentage calculations (IH + LP only). baseVD vem da memo `dash`.
  const baseDA = matches2; // all_lp_DA already computed
  const pctLtpVd = baseVD > 0 ? ((quantity_LTP_VD / baseVD) * 100).toFixed(1) : null;
  const pctExLtpVd = baseVD > 0 ? ((quantity_EX_LTP_VD / baseVD) * 100).toFixed(1) : null;
  const pctLtpRacRef = baseDA > 0 ? ((quantity_LTP_RAC_REF / baseDA) * 100).toFixed(1) : null;
  const pctExLtpRacRef = baseDA > 0 ? ((quantity_EX_LTP_RAC_REF / baseDA) * 100).toFixed(1) : null;
  const pctLtpWsm = baseDA > 0 ? ((quantity_LTP_WSM / baseDA) * 100).toFixed(1) : null;

  // % LTP semanal = qtty LTP ACUMULADA da semana (VD/DA) / total de pendências
  // + reparo completo daquela linha (baseVD/baseDA — mesma base usada acima
  // pro % ao vivo, mas aqui o numerador é o acumulado dom-hoje, não o do dia).
  const weeklyLtpPercent = {
    vd: baseVD > 0 && ltpAccumulated.data ? ((ltpAccumulated.data.vd / baseVD) * 100).toFixed(1) : null,
    da: baseDA > 0 && ltpAccumulated.data ? ((ltpAccumulated.data.da / baseDA) * 100).toFixed(1) : null,
    exVd: baseVD > 0 && ltpAccumulated.data ? ((ltpAccumulated.data.exVd / baseVD) * 100).toFixed(1) : null,
    exDa: baseDA > 0 && ltpAccumulated.data ? ((ltpAccumulated.data.exDa / baseDA) * 100).toFixed(1) : null,
  };

  // Séries curtas (últimos 24 snapshots) pras sparklines dos KPIs do resumo.
  const sparks = React.useMemo(() => {
    const recent = (Array.isArray(history) ? history : []).slice(-24);
    const pick = (fn) => recent.map(fn).filter((v) => typeof v === "number" && Number.isFinite(v));
    return {
      inRoute: pick((h) => h.inRoute),
      rtatVd: pick((h) => h.average),
      rtatDa: pick((h) => h.average2),
      ltp: pick((h) => (h.quantity_LTP_VD || 0) + (h.quantity_EX_LTP_VD || 0) + (h.quantity_LTP_RAC_REF || 0) + (h.quantity_EX_LTP_RAC_REF || 0) + (h.quantity_LTP_WSM || 0)),
    };
  }, [history]);

  const quantity_complete_CI_LP = planilha_CI_Complete_LP.length;
  const quantity_complete_CI_OW_X09 = planilha_CI_Complete_OW_X09.length;
  const quantity_complete_CI_OW_NOT_X09 = planilha_CI_Complete_OW_NOT_X09.length;

  // Mapeamento e controle de evolução
  const getComparisonSnapshot = () => {
    if (!history || history.length === 0) return null;

    const now = Date.now();
    let targetTime = 0;
    let minAge = 0;

    if (comparisonMode === "last") {
      return history.length >= 2 ? history[history.length - 2] : null;
    } else if (comparisonMode === "day") {
      targetTime = now - 24 * 60 * 60 * 1000;
      minAge = 12 * 60 * 60 * 1000; // Mínimo de 12 horas de idade
    } else if (comparisonMode === "week") {
      targetTime = now - 7 * 24 * 60 * 60 * 1000;
      minAge = 3 * 24 * 60 * 60 * 1000; // Mínimo de 3 dias de idade
    } else if (comparisonMode === "month") {
      targetTime = now - 30 * 24 * 60 * 60 * 1000;
      minAge = 15 * 24 * 60 * 60 * 1000; // Mínimo de 15 dias de idade
    }

    let closestEntry = null;
    let minDiff = Infinity;

    for (const entry of history) {
      const age = now - entry.timestamp;
      if (age < minAge) continue; // Ignora registros muito recentes para essa comparação

      const diff = Math.abs(entry.timestamp - targetTime);
      if (diff < minDiff) {
        minDiff = diff;
        closestEntry = entry;
      }
    }

    // Ainda não existe histórico velho o suficiente para essa janela (ex: ferramenta
    // em uso há menos de 3/15 dias) — em vez de não mostrar nada, usa o snapshot mais
    // antigo disponível, que é a melhor comparação possível até o histórico crescer.
    if (!closestEntry && history.length >= 2) {
      closestEntry = history[0];
    }

    return closestEntry;
  };

  const compSnapshot = getComparisonSnapshot();

  const calcDiff = (currentVal, metricKey, isFloat = false) => {
    // Em simulação não há "variação vs histórico" (seria comparar futuro com passado).
    if (futureDays || !compSnapshot || compSnapshot[metricKey] === undefined) return null;
    const histVal = compSnapshot[metricKey];
    const diff = currentVal - histVal;
    if (isFloat) {
      return parseFloat(diff.toFixed(2));
    }
    return diff;
  };

  // Leitura do dia (faixa de insights): status + o que mais se moveu vs comparação.
  const comparisonLabelMap = { last: "últimos dados", day: "ontem", week: "semana passada", month: "mês passado" };
  const insights = buildInsights({
    rtatVd: parseFloat(average.toFixed(2)) || 0,
    rtatDa: parseFloat(average2.toFixed(2)) || 0,
    overdue: quantity_Oudated_IH || 0,
    daNoParts: quantity_DA_noParts || 0,
    comparisonLabel: compSnapshot ? (comparisonLabelMap[comparisonMode] || null) : null,
    movers: [
      { label: "LTP VD", diff: calcDiff(quantity_LTP_VD, "quantity_LTP_VD"), betterWhenLower: true },
      { label: "EX-LTP VD", diff: calcDiff(quantity_EX_LTP_VD, "quantity_EX_LTP_VD"), betterWhenLower: true },
      { label: "Em Rota", diff: calcDiff(inRouteOrders.length || 0, "inRoute"), betterWhenLower: false },
      { label: "Desatualizadas", diff: calcDiff(quantity_all_outdated_orders, "quantity_all_outdated_orders"), betterWhenLower: true },
      { label: "RTAT DA", diff: calcDiff(parseFloat(average2.toFixed(2)) || 0, "average2", true), betterWhenLower: true },
    ],
  });

  // Timer do debounce da gravação de histórico (evita snapshots de estados
  // transitórios durante o carregamento em etapas — ver effect abaixo).
  const historySaveTimer = React.useRef(null);

  useEffect(() => {
    if (combinedData.length <= 1) return;
    // Simulação do futuro: valores fictícios, jamais persistir no histórico.
    if (futureDays) return;

    // Calcular métricas para o histórico
    const currentMetrics = {
      quantity_LTP_VD: quantity_LTP_VD || 0,
      quantity_EX_LTP_VD: quantity_EX_LTP_VD || 0,
      inRoute: inRouteOrders.length || 0,
      quantity_LTP_RAC_REF: quantity_LTP_RAC_REF || 0,
      quantity_EX_LTP_RAC_REF: quantity_EX_LTP_RAC_REF || 0,
      quantity_LTP_WSM: quantity_LTP_WSM || 0,
      quantity_LTP_VD_CI: quantity_LTP_VD_CI || 0,
      quantity_LTP_MX_CI: quantity_LTP_MX_CI || 0,
      quantity_FTF: quantity_FTF || 0,
      quantityDa: quantityDa || 0,
      quantity_LP_up_to_3_days: quantity_LP_up_to_3_days || 0,
      quantity_all_outdated_orders: quantity_all_outdated_orders || 0,
      quantity_ALL_DA_OW: quantity_ALL_DA_OW || 0,
      quantity_DA_noParts: quantity_DA_noParts || 0,
      quantity_Oudated_IH: quantity_Oudated_IH || 0,
      quantity_Oudated_Repair_complete_IH: quantity_Oudated_Repair_complete_IH || 0,
      quantity_complete_CI_LP: quantity_complete_CI_LP || 0,
      quantity_complete_CI_OW_X09: quantity_complete_CI_OW_X09 || 0,
      quantity_complete_CI_OW_NOT_X09: quantity_complete_CI_OW_NOT_X09 || 0,
      quantity_POTENTIAL_first_visit: quantity_POTENTIAL_first_visit || 0,
      quantity_agenda_today: quantity_agenda_today || 0,
      quantity_agenda_tomorrow: quantity_agenda_tomorrow || 0,
      average: parseFloat(average.toFixed(2)) || 0,
      average2: parseFloat(average2.toFixed(2)) || 0,
      quantity_total_vd_lp: baseVD || 0,
      quantity_total_da_lp: baseDA || 0
    };

    // Só salva se for diferente do último registro no histórico
    const lastEntry = history[history.length - 1];
    const isDifferent = !lastEntry || Object.keys(currentMetrics).some(
      key => currentMetrics[key] !== lastEntry[key]
    );
    if (!isDifferent) return;

    // DEBOUNCE: só persiste depois que as métricas ficam ESTÁVEIS por 15s.
    // Durante o carregamento em etapas (data1 -> rotas assíncronas -> cidades), os
    // valores passam por estados intermediários (ex: "Em Rota" = 0 antes das rotas
    // chegarem) que eram gravados como snapshots e viravam PICOS FALSOS no gráfico.
    // Esperando assentar, grava-se apenas o valor final estável de cada carga.
    clearTimeout(historySaveTimer.current);
    historySaveTimer.current = setTimeout(() => {
      const cleanSource = getCleanSourceName(dataSource);
      const newEntry = { timestamp: Date.now(), ...currentMetrics };

      setHistory(prev => {
        const next = [...prev, newEntry];
        try {
          localStorage.setItem(`tracking_metrics_history_${cleanSource}`, JSON.stringify(next));
        } catch (e) { /* localStorage cheio/indisponível — segue só com o Supabase */ }
        return next;
      });

      (async () => {
        try {
          const { error } = await supabase
            .from('asc_metrics_history')
            .insert([{
              table_name: cleanSource,
              quantity_ltp_vd: currentMetrics.quantity_LTP_VD,
              quantity_ex_ltp_vd: currentMetrics.quantity_EX_LTP_VD,
              in_route: currentMetrics.inRoute,
              quantity_ltp_rac_ref: currentMetrics.quantity_LTP_RAC_REF,
              quantity_ex_ltp_rac_ref: currentMetrics.quantity_EX_LTP_RAC_REF,
              quantity_ltp_wsm: currentMetrics.quantity_LTP_WSM,
              quantity_ltp_vd_ci: currentMetrics.quantity_LTP_VD_CI,
              quantity_ltp_mx_ci: currentMetrics.quantity_LTP_MX_CI,
              quantity_ftf: currentMetrics.quantity_FTF,
              quantity_da: currentMetrics.quantityDa,
              quantity_lp_up_to_3_days: currentMetrics.quantity_LP_up_to_3_days,
              quantity_all_outdated_orders: currentMetrics.quantity_all_outdated_orders,
              quantity_all_da_ow: currentMetrics.quantity_ALL_DA_OW,
              quantity_da_noparts: currentMetrics.quantity_DA_noParts,
              quantity_oudated_ih: currentMetrics.quantity_Oudated_IH,
              quantity_oudated_repair_complete_ih: currentMetrics.quantity_Oudated_Repair_complete_IH,
              quantity_complete_ci_lp: currentMetrics.quantity_complete_CI_LP,
              quantity_complete_ci_ow_x09: currentMetrics.quantity_complete_CI_OW_X09,
              quantity_complete_ci_ow_not_x09: currentMetrics.quantity_complete_CI_OW_NOT_X09,
              quantity_potential_first_visit: currentMetrics.quantity_POTENTIAL_first_visit,
              quantity_agenda_today: currentMetrics.quantity_agenda_today,
              quantity_agenda_tomorrow: currentMetrics.quantity_agenda_tomorrow,
              average: currentMetrics.average,
              average2: currentMetrics.average2,
              quantity_total_vd_lp: currentMetrics.quantity_total_vd_lp,
              quantity_total_da_lp: currentMetrics.quantity_total_da_lp
            }]);
          if (error) throw error;
          console.log('[Supabase History] ✅ Snapshot salvo em asc_metrics_history (table_name=' + cleanSource + ').');
        } catch (err) {
          console.error(
            '[Supabase History] ❌ FALHA ao salvar snapshot em asc_metrics_history. ' +
            'Verifique se a tabela existe e o RLS permite INSERT (rode supabase/migrations/asc_metrics_history.sql).',
            err
          );
        }
      })();
    }, 15000);

    return () => clearTimeout(historySaveTimer.current);
  }, [
    combinedData,
    quantity_LTP_VD,
    quantity_EX_LTP_VD,
    inRouteOrders,
    quantity_LTP_RAC_REF,
    quantity_EX_LTP_RAC_REF,
    quantity_LTP_WSM,
    quantity_LTP_VD_CI,
    quantity_LTP_MX_CI,
    quantity_FTF,
    quantityDa,
    quantity_LP_up_to_3_days,
    quantity_all_outdated_orders,
    quantity_ALL_DA_OW,
    quantity_DA_noParts,
    quantity_Oudated_IH,
    quantity_Oudated_Repair_complete_IH,
    quantity_complete_CI_LP,
    quantity_complete_CI_OW_X09,
    quantity_complete_CI_OW_NOT_X09,
    quantity_POTENTIAL_first_visit,
    quantity_agenda_today,
    quantity_agenda_tomorrow,
    average,
    average2,
    baseVD,
    baseDA,
    futureDays,
    history,
    setHistory,
    dataSource
  ]);

  // Status distintos presentes nos eventos carregados — popula o dropdown
  // sem precisar de uma lista fixa (a planilha decide os valores possíveis).
  const calendarStatusOptions = React.useMemo(() => {
    const set = new Set();
    events.forEach((e) => { if (e.status) set.add(e.status); });
    return Array.from(set).sort();
  }, [events]);

  const filteredCalendarEvents = React.useMemo(() => {
    return events.filter((e) =>
      calendarTypeFilter[e.type] !== false &&
      (calendarStatusFilter === "all" || e.status === calendarStatusFilter)
    );
  }, [events, calendarTypeFilter, calendarStatusFilter]);

  // Agrupa os eventos do dia selecionado por Reason (motivo) — grupos maiores
  // primeiro, já que é o que mais provavelmente interessa numa lista longa.
  const calendarDayGroups = React.useMemo(() => {
    if (!calendarDayDetail) return [];
    const map = new Map();
    calendarDayDetail.events.forEach((e) => {
      const key = e.reason || "Sem motivo";
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(e);
    });
    return Array.from(map.entries()).sort((a, b) => b[1].length - a[1].length);
  }, [calendarDayDetail]);

  const eventCounts = React.useMemo(() => {
    const counts = {};
    filteredCalendarEvents.forEach((event) => {
      const dateKey = moment(event.start).format("YYYY-MM-DD");
      counts[dateKey] = (counts[dateKey] || 0) + 1;
    });
    return counts;
  }, [filteredCalendarEvents]);

  const components = React.useMemo(
    () => ({
      event: CustomEvent,
      month: {
        dateHeader: ({ date, label, onDrillDown }) => {
          const dateKey = moment(date).format("YYYY-MM-DD");
          const count = eventCounts[dateKey] || 0;
          return (
            <div className="flex items-center justify-between mx-2 mt-1 pb-1">
              {count > 0 ? (
                <div
                  className="flex items-center gap-1 bg-indigo-50 border border-indigo-100 text-indigo-700 px-2 py-0.5 rounded-md"
                  title="Quantidade de eventos"
                >
                  <span className="text-[10px] font-medium uppercase tracking-wide text-indigo-400">Qtd:</span>
                  <span className="text-xs font-bold">{count}</span>
                </div>
              ) : (
                <span></span>
              )}
              <button
                onClick={onDrillDown}
                className="text-sm font-bold text-slate-700 hover:text-indigo-600 hover:bg-slate-50 px-2 py-0.5 rounded transition-all"
                title="Ver dia"
              >
                {label}
              </button>
            </div>
          );
        },
      },
    }),
    [eventCounts]
  );

  const renderBadge = (cellValue) => {
    if (typeof cellValue !== 'string') return cellValue;
    const val = cellValue.trim().toUpperCase();
    
    const badges = {
      'VD': 'bg-blue-100 text-blue-800',
      'LP': 'bg-fuchsia-100 text-fuchsia-800',
      'OW': 'bg-orange-100 text-orange-800',
      'LTP': 'bg-slate-800 text-white',
      'EX LTP': 'bg-yellow-100 text-yellow-800',
      'DA': 'bg-red-100 text-red-800',
      'CI': 'bg-indigo-100 text-indigo-800'
    };
    
    if (badges[val]) {
      return <span className={"px-2.5 py-1 rounded-full text-xs font-bold tracking-wide " + badges[val]}>{val}</span>;
    }
    return cellValue;
  };

  const renderRow = (row, rowIndex, columns) => {
    const os1 = String(row[0] || "").trim();
    const os2 = String(row[1] || "").trim();
    const os3 = String(row[2] || "").trim();

    const inSet = (set) => set.some(r => {
      const id = String(r[1] || r[2] || '').trim();
      return id === os1 || id === os2 || id === os3;
    });

    let status = null;

    if (inSet(inRouteByStatus.finalizadas)) status = 'done';
    else if (inSet(inRouteByStatus.pendentes)) status = 'pending';
    else if (inSet(inRouteByStatus.a_fazer)) status = 'route';

    return (
      <tr key={rowIndex} className={rowClass(status)}>
        {columns.map((colIndex, i) => (
          <td key={colIndex}>
            {renderBadge(row[colIndex])}
            {i === 0 && <RowTag status={status} />}
          </td>
        ))}
      </tr>
    );
  };


  // Função renderRowLTP com marcação de LTP (amarelo) e EX-LTP (vermelho) por pending_aging_days
  const LTP_DA_THRESHOLD = 5;
  const EX_LTP_DA_THRESHOLD = 10;
  const LTP_DTV_THRESHOLD = 5;
  const EX_LTP_DTV_THRESHOLD = 10;

  const renderRowLTP = (row, rowIndex, columns, ltpThreshold, exLtpThreshold) => {
    const aging = parseFloat(row[15]) || 0;
    const os1 = String(row[0] || '').trim();
    const os2 = String(row[1] || '').trim();
    const os3 = String(row[2] || '').trim();

    const inSet = (set) => set.some(r => {
      const id = String(r[1] || r[2] || '').trim();
      return id === os1 || id === os2 || id === os3;
    });

    // Busca nome da rota para esta OS
    const routeName = orderRouteMap[os2] || orderRouteMap[os3] || orderRouteMap[os1] || null;

    let status = null;

    if (inSet(inRouteByStatus.finalizadas)) status = 'done';
    else if (inSet(inRouteByStatus.pendentes)) status = 'pending';
    else if (inSet(inRouteByStatus.a_fazer)) status = 'route';
    else if (aging >= exLtpThreshold) status = 'exltp';
    else if (aging >= ltpThreshold) status = 'ltp';

    return (
      <tr key={rowIndex} className={rowClass(status)}>
        {columns.map((colIndex, i) => (
          <td key={colIndex}>
            {colIndex === 38
              ? (routeName
                  ? <span className="text-blue-700 font-semibold">{routeName}</span>
                  : <span className="text-slate-400 text-[11px]">—</span>)
              : renderBadge(row[colIndex])
            }
            {i === 0 && <RowTag status={status} />}
          </td>
        ))}
      </tr>
    );
  };

  // Envolve uma planilha togglável no DataTable — busca por OS, ordenação por
  // coluna, paginação e export — preservando a coloração das linhas (em rota,
  // LTP/EX-LTP) via o renderRow/renderRowLTP passado. title/icon/legend dão à
  // seção o mesmo acabamento de card do resto do dashboard (substituem o <h2> cru).
  const planilhaTable = (data, cols, rowRenderer, header = combinedData[0], title = '', icon = null, legend = null) => (
    <DataTable data={data} columns={cols} headerRow={header} renderRow={rowRenderer} title={title} icon={icon} legend={legend} />
  );

  // Header das tabelas de análise LTP: rótulos customizados nas colunas 38 e 24.
  const ltpAnalysisHeader = (() => {
    const h = [...(combinedData[0] || [])];
    h[38] = 'Técnico / Rota';
    h[24] = 'Previsão Atend.';
    return h;
  })();

  return (
    <MainContainer>
      {presentationMode && (
        <PresentationMode
          onExit={() => setPresentationMode(false)}
          metrics={{
            quantity_LTP_VD,
            quantity_EX_LTP_VD,
            quantity_LTP_RAC_REF,
            quantity_EX_LTP_RAC_REF,
            quantity_LTP_WSM,
            quantity_LTP_VD_CI,
            quantity_LTP_MX_CI,
            inRouteCount: inRouteOrders?.length || 0,
            rtatVd: average?.toFixed(2) || 0,
            rtatDa: average2?.toFixed(2) || 0,
            totalAllDaLp: quantityDa || 0,
            totalAllVdLp: matches || 0,
            quantity_DA_noParts,
            quantity_Oudated_IH,
            quantity_Oudated_Repair_complete_IH,
            quantity_agenda_today,
            quantity_agenda_tomorrow,
            quantity_POTENTIAL_first_visit,
            totalDa: quantityDa || 0,
          }}
        />
      )}
      <HeaderComponent
        presentationMode={presentationMode}
        onTogglePresentation={() => setPresentationMode(!presentationMode)}
        dataLoaded={combinedData.length > 1}
        dataSource={dataSource}
        lastUpdated={lastUpdated}
        title={TAB_TITLES[activeTab] || "Visão Geral"}
        subtitle={hasData ? `${(combinedData.length - 1).toLocaleString("pt-BR")} ordens na base` : "Carregue a planilha para começar"}
        futureDays={futureDays}
        onFutureDaysChange={setFutureDays}
      />

      {/* No celular o resumo só aparece no Dashboard; nas outras abas ele empurraria o conteúdo uma tela pra baixo. */}
      {/* Topo: uma tese só. Com dados → resumo executivo (a fileira herói, com os
          dois RTAT integrados). Sem dados → convite a carregar a planilha. */}
      <div className={`max-w-screen-2xl mx-auto w-full px-3 sm:px-4 pt-3 pb-4 enter-up ${activeTab === 0 ? "" : "max-md:hidden"}`}>
        {hasData ? (
          <ExecutiveSummary
            metrics={{
              totalLtpAll: (quantity_LTP_VD || 0) + (quantity_EX_LTP_VD || 0) + (quantity_LTP_RAC_REF || 0) + (quantity_EX_LTP_RAC_REF || 0) + (quantity_LTP_WSM || 0),
              totalBase: (matches || 0) + (quantityDa || 0),
              pctPenetration: ((matches || 0) + (quantityDa || 0)) > 0 ? (((quantity_LTP_VD || 0) + (quantity_EX_LTP_VD || 0) + (quantity_LTP_RAC_REF || 0) + (quantity_EX_LTP_RAC_REF || 0) + (quantity_LTP_WSM || 0)) / ((matches || 0) + (quantityDa || 0)) * 100).toFixed(1) : '0.0',
              inRouteCount: inRouteOrders?.length || 0,
              rtatVd: average?.toFixed(2) || 0,
              rtatDa: average2?.toFixed(2) || 0,
              overdueCount: quantity_Oudated_IH || 0,
              daNoParts: quantity_DA_noParts || 0,
              agendaToday: quantity_agenda_today || 0,
              ltpVdAccum: ltpAccumulated.data ? ltpAccumulated.data.vd : null,
              ltpDaAccum: ltpAccumulated.data ? ltpAccumulated.data.da : null,
              exLtpVdAccum: ltpAccumulated.data ? ltpAccumulated.data.exVd : null,
              exLtpDaAccum: ltpAccumulated.data ? ltpAccumulated.data.exDa : null,
              ltpAccumPercent: weeklyLtpPercent,
              sparks,
            }}
          />
        ) : (
          <EmptyState onUpload={onUploadPending} />
        )}
        {hasData && futureProjection && (
          <FutureProjectionPanel projection={futureProjection} onReset={() => setFutureDays(0)} />
        )}
        {hasData && <InsightsBar insights={insights} />}
      </div>

      {combinedData.length > 1 && (
        <ControlsBar>
          <span className="label">Comparar Evolução:</span>
          <select
            value={comparisonMode}
            onChange={(e) => setComparisonMode(e.target.value)}
          >
            <option value="last">Últimos dados carregados</option>
            <option value="day">Ontem (1 dia atrás)</option>
            <option value="week">Há 1 semana (7 dias)</option>
            <option value="month">Há 1 mês (30 dias)</option>
          </select>
          {compSnapshot ? (
            <span style={{ fontSize: '0.7rem', fontWeight: 600, color: '#94a3b8' }}>
              Comparando com {new Date(compSnapshot.timestamp).toLocaleDateString('pt-BR')} {new Date(compSnapshot.timestamp).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
            </span>
          ) : (
            <span style={{ fontSize: '0.7rem', fontWeight: 600, color: '#94a3b8' }}>
              Histórico insuficiente ainda para comparar
            </span>
          )}
        </ControlsBar>
      )}

      <BasicTabs activeTab={activeTab} onTabChange={onTabChange}>
        <Dashboard>
          {hasData && (<>
          <StatCard title="LTP VD IH" value={quantity_LTP_VD} percentage={pctLtpVd} onClick={() => toggleVisibility(1)} isActive={visibleComponents[1]} iconName="Activity" diff={calcDiff(quantity_LTP_VD, 'quantity_LTP_VD')} />
          <StatCard title="EX LTP VD IH" value={quantity_EX_LTP_VD} percentage={pctExLtpVd} onClick={() => toggleVisibility(21)} isActive={visibleComponents[21]} iconName="Activity" diff={calcDiff(quantity_EX_LTP_VD, 'quantity_EX_LTP_VD')} />
          <StatCard title="Ordens em Rota" value={inRouteOrders.length || 0} onClick={() => toggleVisibility(40)} isActive={visibleComponents[40]} iconName="Truck" diff={calcDiff(inRouteOrders.length || 0, 'inRoute')} />
          <StatCard title="LTP REF/RAC IH" value={quantity_LTP_RAC_REF} percentage={pctLtpRacRef} onClick={() => toggleVisibility(2)} isActive={visibleComponents[2]} iconName="Activity" diff={calcDiff(quantity_LTP_RAC_REF, 'quantity_LTP_RAC_REF')} />
          <StatCard title="EX-LTP REF/RAC" value={quantity_EX_LTP_RAC_REF} percentage={pctExLtpRacRef} onClick={() => toggleVisibility(20)} isActive={visibleComponents[20]} iconName="Activity" diff={calcDiff(quantity_EX_LTP_RAC_REF, 'quantity_EX_LTP_RAC_REF')} />
          <StatCard title="LTP WSM/HKE" value={quantity_LTP_WSM} percentage={pctLtpWsm} onClick={() => toggleVisibility(3)} isActive={visibleComponents[3]} iconName="Activity" diff={calcDiff(quantity_LTP_WSM, 'quantity_LTP_WSM')} />
          <StatCard title="LTP VD CI" value={quantity_LTP_VD_CI} onClick={() => toggleVisibility(4)} isActive={visibleComponents[4]} type="CI" iconName="Activity" diff={calcDiff(quantity_LTP_VD_CI, 'quantity_LTP_VD_CI')} />
          <StatCard title="LTP MX CI" value={quantity_LTP_MX_CI} onClick={() => toggleVisibility(5)} isActive={visibleComponents[5]} type="CI" iconName="Activity" diff={calcDiff(quantity_LTP_MX_CI, 'quantity_LTP_MX_CI')} />
          <StatCard title="FTF (ST025)" value={quantity_FTF} onClick={() => toggleVisibility(60)} isActive={visibleComponents[60]} iconName="CheckCircle" diff={calcDiff(quantity_FTF, 'quantity_FTF')} />
          </>)}
        </Dashboard>
        <Dashboard>
          {hasData && (<>
          <StatCard title="Todos DA LP" value={quantityDa} onClick={() => toggleVisibility(91)} isActive={visibleComponents[91]} diff={calcDiff(quantityDa, 'quantityDa')} />
          <StatCard title="Todos DTV LP" value={quantity_all_DTV_LP} onClick={() => toggleVisibility(92)} isActive={visibleComponents[92]} diff={calcDiff(quantity_all_DTV_LP, 'quantity_all_DTV_LP')} />
          <StatCard title="D+3" value={quantity_LP_up_to_3_days} onClick={() => toggleVisibility(80)} isActive={visibleComponents[80]} type="CI" diff={calcDiff(quantity_LP_up_to_3_days, 'quantity_LP_up_to_3_days')} />
          <StatCard title="Ordens Desatualizadas" value={quantity_all_outdated_orders} onClick={() => toggleVisibility(81)} isActive={visibleComponents[81]} type="high" iconName="AlertTriangle" diff={calcDiff(quantity_all_outdated_orders, 'quantity_all_outdated_orders')} />

          <StatCard title="Todos DA OW" value={quantity_ALL_DA_OW} onClick={() => toggleVisibility(51)} isActive={visibleComponents[51]} diff={calcDiff(quantity_ALL_DA_OW, 'quantity_ALL_DA_OW')} />

          <StatCard title="DA Sem Peça (OW/LP)" value={quantity_DA_noParts} onClick={() => toggleVisibility(6)} isActive={visibleComponents[6]} diff={calcDiff(quantity_DA_noParts, 'quantity_DA_noParts')} />
          <StatCard title="Consumidor Fora do Prazo" value={quantity_Oudated_IH} onClick={() => toggleVisibility(8)} isActive={visibleComponents[8]} diff={calcDiff(quantity_Oudated_IH, 'quantity_Oudated_IH')} />
          <StatCard title="R. Completo Fora do Prazo" value={quantity_Oudated_Repair_complete_IH} onClick={() => toggleVisibility(9)} isActive={visibleComponents[9]} iconName="CheckCircle" diff={calcDiff(quantity_Oudated_Repair_complete_IH, 'quantity_Oudated_Repair_complete_IH')} />

          <StatCard title="CI R. Completo LP" value={quantity_complete_CI_LP} onClick={() => toggleVisibility(32)} isActive={visibleComponents[32]} type="CI" iconName="CheckCircle" diff={calcDiff(quantity_complete_CI_LP, 'quantity_complete_CI_LP')} />

          <StatCard title="CI R. Completo OW - X09" value={quantity_complete_CI_OW_X09} onClick={() => toggleVisibility(33)} isActive={visibleComponents[33]} type="CI" iconName="CheckCircle" diff={calcDiff(quantity_complete_CI_OW_X09, 'quantity_complete_CI_OW_X09')} />

          <StatCard title="CI R. Completo OW" value={quantity_complete_CI_OW_NOT_X09} onClick={() => toggleVisibility(34)} isActive={visibleComponents[34]} type="CI" iconName="CheckCircle" diff={calcDiff(quantity_complete_CI_OW_NOT_X09, 'quantity_complete_CI_OW_NOT_X09')} />

          <StatCard title="LTP IH Em até 4 dias" value={filteredAndSortedData5.length} onClick={() => toggleVisibility(7)} isActive={visibleComponents[7]} type="normal" diff={calcDiff(filteredAndSortedData5.length, 'quantity_LTP_next_4_days')} />
          <StatCard title="Effect Appointment" value={filteredAndSortedData6.length} onClick={() => toggleVisibility(10)} isActive={visibleComponents[10]} type="normal" diff={calcDiff(filteredAndSortedData6.length, 'quantity_effect_appointment')} />
          <StatCard title="First Visit - Aguardando" value={quantity_POTENTIAL_first_visit} onClick={() => toggleVisibility(11)} isActive={visibleComponents[11]} type="normal" diff={calcDiff(quantity_POTENTIAL_first_visit, 'quantity_POTENTIAL_first_visit')} />
          <StatCard title="Agenda do Dia" value={quantity_agenda_today} onClick={() => toggleVisibility(12)} isActive={visibleComponents[12]} iconName="Calendar" diff={calcDiff(quantity_agenda_today, 'quantity_agenda_today')} />
          <StatCard title="Agenda de Amanhã" value={quantity_agenda_tomorrow} onClick={() => toggleVisibility(13)} isActive={visibleComponents[13]} iconName="Calendar" diff={calcDiff(quantity_agenda_tomorrow, 'quantity_agenda_tomorrow')} />
          </>)}
        </Dashboard>

      <div className="enter-up">
      <TrendCharts history={history} weeklyRtat={weeklyRtat} ltpAccumulated={ltpAccumulated} ltpPercent={weeklyLtpPercent} />
      <DashboardCharts
        dataLtpVd={quantity_LTP_VD || 0}
        dataExLtpVd={quantity_EX_LTP_VD || 0}
        dataLtpRacRef={quantity_LTP_RAC_REF || 0}
        dataExLtpRacRef={quantity_EX_LTP_RAC_REF || 0}
        dataLtpWsm={quantity_LTP_WSM || 0}
        dataDaOudated={quantity_Oudated_IH || 0}
        dataDaCompleteOudated={quantity_Oudated_Repair_complete_IH || 0}
        dataAgendaToday={quantity_agenda_today || 0}
        dataAgendaTomorrow={quantity_agenda_tomorrow || 0}
        rtatVd={average?.toFixed(2) || 0}
        rtatDa={average2?.toFixed(2) || 0}
        rtatVdStatus={rtatVdStatus}
        rtatDaStatus={rtatDaStatus}
        daNoParts={quantity_DA_noParts || 0}
        totalAllDaLp={quantityDa || 0}
        totalAllVdLp={matches || 0}
        backlogReasonData={ftfBacklogReasonEntries}
        backlogRawData={planilha_FTF_Backlog_IH}
        backlogHeaders={combinedData[0] || []}
        showSectionHeader
      />
      </div>
      <CalendarContainer>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5">
              <div className="shrink-0 w-9 h-9 rounded-xl bg-indigo-50 ring-2 ring-indigo-500/20 flex items-center justify-center">
                <CalendarIcon size={18} className="text-indigo-600" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-800 leading-tight">Calendário de Atendimentos</h2>
                <p className="text-[11px] text-slate-400">
                  {filteredCalendarEvents.length}
                  {filteredCalendarEvents.length !== events.length ? ` de ${events.length}` : ""}
                  {" "}{events.length === 1 ? "evento" : "eventos"}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={calendarStatusFilter}
                onChange={(e) => setCalendarStatusFilter(e.target.value)}
                className="text-xs font-semibold text-slate-600 border border-slate-200 rounded-lg px-2 py-1.5 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 max-w-[180px]"
                title="Filtrar por status"
              >
                <option value="all">Todos os status</option>
                {calendarStatusOptions.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              <div className="flex items-center gap-1.5">
                {CALENDAR_TYPE_META.map(({ key, background, border, text }) => {
                  const active = calendarTypeFilter[key] !== false;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setCalendarTypeFilter((prev) => ({ ...prev, [key]: !active }))}
                      className="calendar-type-chip flex items-center gap-1.5 text-xs font-bold px-2 py-1 rounded-full border transition-all"
                      style={active
                        ? { background, borderColor: border, color: text }
                        : { background: "#f8fafc", borderColor: "#e2e8f0", color: "#94a3b8" }}
                      title={active ? `Ocultar ${key}` : `Mostrar ${key}`}
                    >
                      <span className="w-2 h-2 rounded-full" style={{ background: active ? border : "#cbd5e1" }} />
                      {key}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          <Calendar
            localizer={localizer}
            events={filteredCalendarEvents}
            startAccessor="start"
            endAccessor="end"
            style={{ height: 650 }}
            eventPropGetter={eventPropGetter}
            components={components}
            popup={false}
            onShowMore={(dayEvents, date) => setCalendarDayDetail({ date, events: dayEvents })}
            doShowMoreDrillDown={false}
          />

          {calendarDayDetail && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4"
              onClick={() => setCalendarDayDetail(null)}
            >
              <div
                className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg max-h-[80vh] flex flex-col"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 shrink-0">
                  <div>
                    <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                      {calendarDayDetail.events.length} atendimentos
                    </p>
                    <h3 className="text-base font-bold text-slate-800 leading-tight capitalize">
                      {moment(calendarDayDetail.date).format("dddd, D [de] MMMM")}
                    </h3>
                  </div>
                  <button
                    onClick={() => setCalendarDayDetail(null)}
                    className="shrink-0 text-slate-400 hover:text-slate-600 hover:bg-slate-100 p-1.5 rounded-lg transition-colors"
                    aria-label="Fechar"
                  >
                    <X size={18} />
                  </button>
                </div>
                <div className="overflow-y-auto px-5 py-4">
                  {calendarDayGroups.map(([reason, evs]) => (
                    <div key={reason} className="mb-4 last:mb-0">
                      <div className="flex items-center gap-2 mb-2">
                        <span className="text-[11px] font-bold text-indigo-600 uppercase tracking-wider">{reason}</span>
                        <span className="text-[10px] font-semibold text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded-full">{evs.length}</span>
                      </div>
                      <div className="space-y-1.5">
                        {evs.map((e, i) => {
                          const meta = CALENDAR_TYPE_META.find((m) => m.key === e.type);
                          return (
                            <div
                              key={i}
                              className="flex items-center justify-between gap-2 text-xs px-2.5 py-2 rounded-lg"
                              style={{ background: meta?.background, color: meta?.text }}
                            >
                              <span className="font-semibold truncate">
                                {e.os}{e.city ? ` — ${e.city}` : ""}
                              </span>
                              <button
                                onClick={() => navigator.clipboard.writeText(e.os)}
                                className="shrink-0 p-1 rounded hover:bg-white/50 transition-colors"
                                title="Copiar OS"
                              >
                                <ContentCopyIcon sx={{ fontSize: 14 }} />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </CalendarContainer>
        <IntelligencePanel data1={data1} activeRoutes={activeRoutes} dataSource={dataSource} />
        <IndicatorsPanel />
        {userRole === 'admin' ? <UserManagement /> : <div className="text-xs text-slate-500 font-semibold p-6 text-center">Acesso restrito ao administrador.</div>}
      </BasicTabs>

      {
        combinedData.length > 0 && (
          <>
            <div className="max-w-screen-2xl mx-auto w-full px-4 max-sm:px-3 mt-10 mb-3">
              <SectionHeader
                icon={Table2}
                title="Planilhas"
                subtitle="Listas detalhadas das ordens. Clique em um indicador acima para abrir ou ocultar."
                actions={
                  openSheetsCount > 0 && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-600 ring-1 ring-indigo-500/15 text-[11px] font-bold tabular-nums">
                      <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                      {openSheetsCount} {openSheetsCount === 1 ? "aberta" : "abertas"}
                    </span>
                  )
                }
              />
              <div className="mt-3 h-px bg-gradient-to-r from-slate-200 via-slate-200/60 to-transparent" />
            </div>
            <ToggleableComponent isVisible={visibleComponents[1]}>
              {planilhaTable(planilha_LTP_IH_VD_LP, columnsToShow, renderRow, undefined, "EM LTP DTV", Layers)}
            </ToggleableComponent>
            <ToggleableComponent isVisible={visibleComponents[40]}>
              <div className="flex flex-col gap-4">
                {inRouteByStatus.a_fazer.length > 0 && (
                  <DataTable data={inRouteByStatus.a_fazer} columns={columnsToShow} headerRow={data1[0]} title="Em Rota — A Fazer" icon={Truck} />
                )}
                {inRouteByStatus.pendentes.length > 0 && (
                  <DataTable data={inRouteByStatus.pendentes} columns={columnsToShow} headerRow={data1[0]} title="Em Rota — Pendentes" icon={AlertCircle} />
                )}
                {inRouteByStatus.finalizadas.length > 0 && (
                  <DataTable data={inRouteByStatus.finalizadas} columns={columnsToShow} headerRow={data1[0]} title="Em Rota — Finalizadas" icon={CheckCircle} />
                )}
                {inRouteOrders.length === 0 && (
                  <p className="text-center text-slate-400 text-sm py-6">Nenhuma ordem em rota no momento.</p>
                )}
              </div>
            </ToggleableComponent>
            <ToggleableComponent isVisible={visibleComponents[31]}>
              {planilhaTable(filteredAndSortedData8, columnsToShow, renderRow, undefined, "Todos DA LP", Layers)}
            </ToggleableComponent>

            <ToggleableComponent isVisible={visibleComponents[51]}>
              {planilhaTable(planilha_ALL_DA_OW, columnsToShow, renderRow, undefined, "Todos DA OW", Layers)}
            </ToggleableComponent>

            <ToggleableComponent isVisible={visibleComponents[32]}>
              {planilhaTable(planilha_CI_Complete_LP, columnsToShow_RC, renderRow, undefined, "Todos LP em Reparo Completo", CheckCircle)}
            </ToggleableComponent>

            <ToggleableComponent isVisible={visibleComponents[33]}>
              {planilhaTable(planilha_CI_Complete_OW_X09, columnsToShow_RC, renderRow, undefined, "Todos OW em Reparo Completo — X09", CheckCircle)}
            </ToggleableComponent>

            <ToggleableComponent isVisible={visibleComponents[34]}>
              {planilhaTable(planilha_CI_Complete_OW_NOT_X09, columnsToShow_RC, renderRow, undefined, "Todos OW em Reparo Completo", CheckCircle)}
            </ToggleableComponent>

            <ToggleableComponent isVisible={visibleComponents[21]}>
              {planilhaTable(planilha_EX_LTP_IH_VD_LP, columnsToShow, renderRow, undefined, "EM EX-LTP DTV", AlertCircle)}
            </ToggleableComponent>

            <ToggleableComponent isVisible={visibleComponents[2]}>
              {planilhaTable(planilha_LTP_IH_RAC_REF_LP, columnsToShow, renderRow, undefined, "EM LTP RAC/REF", Layers)}
            </ToggleableComponent>
            <ToggleableComponent isVisible={visibleComponents[20]}>
              {planilhaTable(planilha_EX_LTP_IH_RAC_REF_LP, columnsToShow, renderRow, undefined, "EM EX-LTP RAC/REF", AlertCircle)}
            </ToggleableComponent>
            <ToggleableComponent isVisible={visibleComponents[3]}>
              {planilhaTable(planilha_LTP_IH_WSM_LP, columnsToShow, renderRow, undefined, "EM LTP WSM", Layers)}
            </ToggleableComponent>
            <ToggleableComponent isVisible={visibleComponents[4]}>
              {planilhaTable(filteredAndSortedData9, columnsToShow, renderRow, undefined, "EM LTP DTV CI", Layers)}
            </ToggleableComponent>
            <ToggleableComponent isVisible={visibleComponents[5]}>
              {planilhaTable(filteredAndSortedData10, columnsToShow, renderRow, undefined, "EM LTP MX CI", Layers)}
            </ToggleableComponent>
            <ToggleableComponent isVisible={visibleComponents[6]}>
              {planilhaTable(filteredAndSortedData4, columnsToShow_intoogle, renderRow, undefined, "DA OW e LP sem peças", AlertTriangle)}
            </ToggleableComponent>
            <ToggleableComponent isVisible={visibleComponents[7]}>
              {planilhaTable(filteredAndSortedData5, columnsToShow_intoogle, renderRow, undefined, "Próximos casos a entrar em LTP — superior a 3 dias", Clock)}
            </ToggleableComponent>
            <ToggleableComponent isVisible={visibleComponents[8]}>
              {planilhaTable(filteredAndSortedData11, columnsToShow_type_service, renderRow, undefined, "Consumidor fora do prazo de todos os serviços", AlertTriangle)}
            </ToggleableComponent>
            <ToggleableComponent isVisible={visibleComponents[9]}>
              {planilhaTable(filteredAndSortedData12, columnsToShow_complete_repair, renderRow, undefined, "Reparo completo fora do prazo de todos os serviços", AlertTriangle)}
            </ToggleableComponent>
            <ToggleableComponent isVisible={visibleComponents[11]}>
              {planilhaTable(filteredAndSortedData15, columnsToShow_complete_repair, renderRow, undefined, "Reparo completo do dia que deu entrada hoje mesmo", CheckCircle)}
            </ToggleableComponent>
            <ToggleableComponent isVisible={visibleComponents[10]}>
              <div className="flex flex-col gap-4">
                {planilhaTable(filteredAndSortedData6, columnsToShow_intoogle, renderRow, undefined, "Effect Appointment", CalendarIcon)}
                {planilhaTable(filteredAndSortedData13, columnsToShow_intoogle, renderRow, undefined, "Effect Appointment — corrija estas datas para bater", CalendarIcon)}
                {planilhaTable(filteredAndSortedData14, columnsToShow_intoogle, renderRow, undefined, "Effect Appointment — corrija estas datas para bater", CalendarIcon)}
              </div>
            </ToggleableComponent>
            <ToggleableComponent isVisible={visibleComponents[12]}>
              {planilhaTable(filteredAndSortedData16, columnsToShow_complete_repair, renderRow, undefined, "Agenda do Dia", CalendarIcon)}
            </ToggleableComponent>
            <ToggleableComponent isVisible={visibleComponents[13]}>
              {planilhaTable(filteredAndSortedData17, columnsToShow_complete_repair, renderRow, undefined, "Agenda de Amanhã", CalendarIcon)}
            </ToggleableComponent>
            <ToggleableComponent isVisible={visibleComponents[60]}>
              {planilhaTable(planilha_FTF, columnsToShow_FTF, renderRow, undefined, "FTF — Status Code ST025", CheckCircle)}
            </ToggleableComponent>

            <ToggleableComponent isVisible={visibleComponents[80]}>
              {planilhaTable(planilha_LP_up_to_3_days, columnsToShow, renderRow, undefined, "D+3 — Todos os casos LP com até 3 dias", Clock)}
            </ToggleableComponent>

            <ToggleableComponent isVisible={visibleComponents[81]}>
              {planilhaTable(planilha_all_outdated_orders, columnsToShow, renderRow, undefined, "Ordens Desatualizadas — todas as ordens com data passada", AlertTriangle)}
            </ToggleableComponent>

            {/* Card 91 - DA LP com marcação LTP/EX-LTP e Rota/Previsão */}
            <ToggleableComponent isVisible={visibleComponents[91]}>
              {planilhaTable(
                filteredAndSortedData8, columnsToShow_ltp_analysis,
                (row, i, c) => renderRowLTP(row, i, c, LTP_DA_THRESHOLD, EX_LTP_DA_THRESHOLD),
                ltpAnalysisHeader, "Todos DA LP — Análise de Rota e LTP", Route,
                <>
                  <LegendDot background="#fef3c7" border="#f59e0b" label={`LTP (≥${LTP_DA_THRESHOLD} dias)`} />
                  <LegendDot background="#ffe4e6" border="#f43f5e" label={`EX-LTP (≥${EX_LTP_DA_THRESHOLD} dias)`} />
                  <LegendDot background="#dbeafe" border="#2563eb" label="Em Rota" />
                  <LegendDot background="#fee2e2" border="#dc2626" label="Pendente" />
                  <LegendDot background="#dcfce7" border="#16a34a" label="Concluída" />
                </>
              )}
            </ToggleableComponent>

            {/* Card 92 - DTV LP com marcação LTP/EX-LTP e Rota/Previsão */}
            <ToggleableComponent isVisible={visibleComponents[92]}>
              {planilhaTable(
                planilha_all_DTV_LP, columnsToShow_ltp_analysis,
                (row, i, c) => renderRowLTP(row, i, c, LTP_DTV_THRESHOLD, EX_LTP_DTV_THRESHOLD),
                ltpAnalysisHeader, "Todos DTV LP — Análise de Rota e LTP", Route,
                <>
                  <LegendDot background="#fef3c7" border="#f59e0b" label={`LTP (≥${LTP_DTV_THRESHOLD} dias)`} />
                  <LegendDot background="#ffe4e6" border="#f43f5e" label={`EX-LTP (≥${EX_LTP_DTV_THRESHOLD} dias)`} />
                  <LegendDot background="#dbeafe" border="#2563eb" label="Em Rota" />
                  <LegendDot background="#fee2e2" border="#dc2626" label="Pendente" />
                  <LegendDot background="#dcfce7" border="#16a34a" label="Concluída" />
                </>
              )}
            </ToggleableComponent>
          </>
        )
      }
    </MainContainer >
  );
};

const CalendarContainer = styled.div`
  padding: 24px;
  width: 95%;
  max-width: 1600px;
  margin: 20px auto;
  background-color: color-mix(in srgb, var(--color-surface) 80%, transparent);
  border: 1px solid var(--color-border);
  border-radius: 16px;
  box-shadow: 0 2px 10px -3px rgba(0, 0, 0, 0.05);

  @media (max-width: 640px) {
    padding: 12px;
    width: calc(100% - 1.5rem);
    margin: 12px auto;
  }
`;
const UploadBox = styled.div`
  display: flex;
  margin: 10px 20px;
  align-items: center;
  justify-content: space-between;
  width: calc(100% - 40px);
  p {
    margin-left: 5px;
  }
`;





// Grade de StatCards. É um container do framer-motion: os StatCards (que têm
// `variants`) entram em cascata orquestrados daqui.
const Dashboard = styled(motion.div).attrs({
  variants: containerVariants(0.035),
  initial: "hidden",
  animate: "show",
})`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 1rem;
  max-width: 1536px;
  margin: 1.25rem auto;
  padding: 0 1rem;

  @media (max-width: 640px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.75rem;
    padding: 0 0.75rem;
  }
`;
const MainContainer = styled.div`
  display: flex;
  flex-direction: column;

  h2 {
    font-weight: 900;
  }
`;

const ControlsBar = styled.div`
  display: flex;
  justify-content: flex-start;
  align-items: center;
  gap: 1rem;
  margin: 1.5rem 1rem 0.5rem;
  background: color-mix(in srgb, var(--color-surface) 70%, transparent);
  backdrop-filter: blur(10px);
  padding: 0.75rem 1.25rem;
  border-radius: 12px;
  border: 1px solid var(--color-border);
  box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.03);
  width: fit-content;

  @media (max-width: 640px) {
    flex-wrap: wrap;
    gap: 0.5rem;
    margin: 1rem 0.75rem 0.5rem;
    padding: 0.6rem 0.85rem;
    width: auto;
  }

  .label {
    font-size: 0.7rem;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: #64748b;
  }

  select {
    padding: 0.4rem 2rem 0.4rem 0.75rem;
    font-size: 0.75rem;
    font-weight: 700;
    color: var(--color-text-primary);
    background-color: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: 8px;
    outline: none;
    cursor: pointer;
    transition: all 0.2s;
    appearance: none;
    background-image: url("data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 20 20'%3e%3cpath stroke='%2364748b' stroke-linecap='round' stroke-linejoin='round' stroke-width='1.5' d='M6 8l4 4 4-4'/%3e%3c/svg%3e");
    background-position: right 0.5rem center;
    background-repeat: no-repeat;
    background-size: 1.25rem;

    &:hover {
      border-color: #cbd5e1;
    }

    &:focus {
      border-color: #3b82f6;
      box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.1);
    }
  }
`;

export default HomePage;
