import React, { createContext, useContext, useState } from 'react';
import { cn } from '@utils/index';

interface TabContextValue {
  activeTab: string;
  setActiveTab: (id: string) => void;
}

const TabContext = createContext<TabContextValue>({ activeTab: '', setActiveTab: () => {} });

interface TabsProps {
  defaultTab: string;
  children: React.ReactNode;
  className?: string;
  onChange?: (tab: string) => void;
}

export const Tabs: React.FC<TabsProps> = ({ defaultTab, children, className, onChange }) => {
  const [activeTab, setActiveTab] = useState(defaultTab);

  const handleChange = (id: string) => {
    setActiveTab(id);
    onChange?.(id);
  };

  return (
    <TabContext.Provider value={{ activeTab, setActiveTab: handleChange }}>
      <div className={cn('w-full', className)}>{children}</div>
    </TabContext.Provider>
  );
};

interface TabListProps {
  children: React.ReactNode;
  className?: string;
  bordered?: boolean;
}

export const TabList: React.FC<TabListProps> = ({ children, className, bordered = true }) => (
  <div
    className={cn(
      'flex items-center overflow-x-auto no-scrollbar',
      bordered && 'border-b border-border-DEFAULT',
      className
    )}
  >
    {children}
  </div>
);

interface TabProps {
  id: string;
  icon?: React.ReactNode;
  count?: number;
  children: React.ReactNode;
  className?: string;
}

export const Tab: React.FC<TabProps> = ({ id, icon, count, children, className }) => {
  const { activeTab, setActiveTab } = useContext(TabContext);
  const isActive = activeTab === id;

  return (
    <button
      onClick={() => setActiveTab(id)}
      className={cn('tab-item', isActive && 'active', className)}
    >
      {icon && <span className="shrink-0">{icon}</span>}
      <span>{children}</span>
      {count !== undefined && (
        <span className="tab-counter">{count > 999 ? '999+' : count}</span>
      )}
    </button>
  );
};

interface TabPanelsProps {
  children: React.ReactNode;
  className?: string;
}

export const TabPanels: React.FC<TabPanelsProps> = ({ children, className }) => (
  <div className={cn('w-full', className)}>{children}</div>
);

interface TabPanelProps {
  id: string;
  children: React.ReactNode;
  className?: string;
}

export const TabPanel: React.FC<TabPanelProps> = ({ id, children, className }) => {
  const { activeTab } = useContext(TabContext);
  if (activeTab !== id) return null;
  return <div className={cn('animate-fade-in', className)}>{children}</div>;
};
