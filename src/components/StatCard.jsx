import React from 'react';
import * as LucideIcons from 'lucide-react';
import { motion } from 'framer-motion';
import { AnimatedNumber, itemVariants } from './ui/motion';

const StatCard = ({ title, value, onClick, isActive, iconName, type = 'normal', size = 'default', percentage, diff }) => {
  const Icon = iconName && LucideIcons[iconName] ? LucideIcons[iconName] : null;

  const isLg = size === 'lg';
  const isSm = size === 'sm';

  const getThemeClasses = () => {
    if (isActive) return 'bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-[0_16px_34px_-14px_rgba(79,110,255,0.9)] border-white/20';
    if (type === 'high') return 'bg-white/80 backdrop-blur-sm bg-gradient-to-br from-white to-red-50/30 hover:to-red-50/70 border-red-200/70 text-red-900 shadow-[0_2px_10px_-3px_rgba(0,0,0,0.05)] hover:border-red-300';
    if (type === 'mid') return 'bg-white/80 backdrop-blur-sm bg-gradient-to-br from-white to-orange-50/30 hover:to-orange-50/70 border-orange-200/70 text-orange-900 shadow-[0_2px_10px_-3px_rgba(0,0,0,0.05)] hover:border-orange-300';
    if (type === 'CI') return 'bg-white/80 backdrop-blur-sm bg-gradient-to-br from-white to-indigo-50/30 hover:to-indigo-50/70 border-indigo-200/70 text-indigo-900 shadow-[0_2px_10px_-3px_rgba(0,0,0,0.05)] hover:border-indigo-300';
    return 'bg-white/80 backdrop-blur-sm bg-gradient-to-br from-white to-slate-50/50 hover:to-slate-50 border-slate-200/70 text-slate-800 shadow-[0_2px_10px_-3px_rgba(0,0,0,0.05)] hover:border-slate-300';
  };

  const getHeaderColor = () => {
    if (isActive) return 'text-white/85';
    if (type === 'high') return 'text-red-600';
    if (type === 'mid') return 'text-orange-600';
    if (type === 'CI') return 'text-indigo-600';
    return 'text-slate-500';
  };

  // A barra de acento carrega informação, não é enfeite: quando há histórico,
  // ela reflete a TENDÊNCIA (subir = piora nestes backlogs → vermelho; cair =
  // melhora → verde). Sem histórico, cai no tom do tipo do card.
  const hasTrend = diff !== undefined && diff !== null && diff !== 0;
  const getAccentColor = () => {
    if (isActive) return 'bg-white/40';
    if (hasTrend) return diff > 0 ? 'bg-rose-400 group-hover:bg-rose-500' : 'bg-emerald-400 group-hover:bg-emerald-500';
    if (type === 'high') return 'bg-red-400 group-hover:bg-red-500';
    if (type === 'mid') return 'bg-orange-400 group-hover:bg-orange-500';
    if (type === 'CI') return 'bg-indigo-400 group-hover:bg-indigo-500';
    return 'bg-slate-300 group-hover:bg-blue-400';
  };

  return (
    <motion.div
      onClick={onClick}
      // variants: entra em cascata quando o pai (grade) orquestra; hover/tap por
      // mola do framer (o translate via classe CSS brigaria com o transform inline).
      variants={itemVariants}
      whileHover={{ y: -4 }}
      whileTap={{ scale: 0.98 }}
      transition={{ type: 'spring', stiffness: 420, damping: 28 }}
      className={`
        relative flex flex-col justify-between rounded-2xl border
        transition-[box-shadow,background-color,border-color] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] cursor-pointer group
        ${getThemeClasses()}
        hover:shadow-[0_14px_30px_-12px_rgba(15,23,42,0.25)]
        ${isLg ? 'p-6 h-[140px]' : isSm ? 'p-3 h-[75px]' : 'p-3.5 min-w-[130px] h-[104px]'}
        flex-1 w-full
      `}
    >
      {/* Header Row */}
      <div className="flex justify-between items-start w-full gap-2">
        <span className={`${isLg ? 'text-sm md:text-base' : isSm ? 'text-[10px]' : 'text-xs md:text-[13px]'} font-bold leading-snug tracking-tight ${getHeaderColor()}`}>
          {title}
        </span>
        {Icon && !isSm && (
          <div className={`${isLg ? 'p-2' : 'p-1.5'} rounded-lg shrink-0 ${isActive ? 'bg-white/20' : 'bg-black/5'} transition-colors`}>
            <Icon size={isLg ? 20 : 16} strokeWidth={2.5} className={isActive ? 'text-white' : getHeaderColor()} />
          </div>
        )}
      </div>

      {/* Value + Percentage + Accent */}
      <div className={`flex flex-col items-start justify-end w-full mt-auto ${isSm ? 'gap-1' : 'gap-1.5'}`}>
        <div className="flex items-end justify-between w-full">
          <div className="flex items-end gap-2">
            <h2 className={`${isLg ? 'text-4xl md:text-5xl' : isSm ? 'text-xl' : 'text-2xl md:text-3xl'} font-bold tracking-tight leading-none ${isActive ? 'text-white' : 'text-slate-900'}`}>
              <AnimatedNumber value={value} />
            </h2>
            {percentage != null && (
              <span className={`text-[11px] font-semibold leading-none mb-0.5 ${isActive ? 'text-blue-300' : 'text-blue-500'}`}>
                {percentage}%
              </span>
            )}
          </div>
          {diff !== undefined && diff !== null && diff !== 0 && (
            <span className={`text-[10px] font-bold flex items-center gap-0.5 px-1.5 py-0.5 rounded-full ${
              diff > 0
                ? 'bg-rose-500/10 text-rose-500 border border-rose-500/20'
                : 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20'
            } leading-none mb-0.5 scale-90 origin-bottom-right shrink-0`}>
              {diff > 0 ? `▲ +${diff}` : `▼ ${diff}`}
            </span>
          )}
        </div>
        <div className={`h-1 ${isLg ? 'w-12' : isSm ? 'w-6' : 'w-8'} rounded-full ${getAccentColor()} transition-colors duration-300 opacity-80`} />
      </div>
    </motion.div>
  );
};

export default StatCard;
