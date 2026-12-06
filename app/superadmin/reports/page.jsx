"use client";

import React, { useState, useEffect } from "react";
import { Filter, Calendar, Layout, List, CheckSquare, Search, X, ChevronRight, TrendingUp, TrendingDown, AlertCircle, Users } from "lucide-react";
import { getApiUrl } from "@/lib/apiConfig";
import FinalSheet from "@/components/FinalSheet";
import {
  readCachedReport,
  writeCachedReport,
  invalidateCachedReports,
  prefetchAdminWorkspace,
} from "@/lib/reportsCache";

export default function SuperAdminReports() {
  const [activeReport, setActiveReport] = useState("Daily Report");
  const [hideZero, setHideZero] = useState(false);
  const [finalSheetData, setFinalSheetData] = useState({ accounts: [] });
  const [dailyReportData, setDailyReportData] = useState({ accounts: [] });
  const [isLoading, setIsLoading] = useState(false);
  const [commissionData, setCommissionData] = useState([]);
  const [reportPeriod, setReportPeriod] = useState("daily"); // daily, monthly, yearly, range
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
  const [selectedMonth, setSelectedMonth] = useState(new Date().toISOString().slice(0, 7)); // YYYY-MM
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear().toString());
  const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0]);
  const [endDate, setEndDate] = useState(new Date().toISOString().split('T')[0]);

  const reportTypes = [
    'Book Detail', 'Book Detail 2', 'Daily PL', 'Daily Report', 'Final Sheet', 'Accounts', 'Commission Report'
  ];

  const [currentUser, setCurrentUser] = useState(null);
  useEffect(() => {
    try {
      const raw = localStorage.getItem("user_session");
      if (raw) setCurrentUser(JSON.parse(raw));
    } catch {}
  }, []);

  const isResetAllowed = !(
    currentUser?.share >= 97 ||
    currentUser?.share === 97 ||
    currentUser?.share === 100 ||
    currentUser?.username?.toLowerCase() === 'md97fs' ||
    currentUser?.username?.toLowerCase() === 'md202fs'
  );

  const getAuthToken = () => {
    const raw = localStorage.getItem("user_session");
    if (!raw) return null;
    try {
      return JSON.parse(raw).token;
    } catch {
      return null;
    }
  };

  const fetchFinalSheet = async (periodOverride = null) => {
    const effectivePeriod = periodOverride || reportPeriod;
    const filterParams = {
      reportType: effectivePeriod,
      date: effectivePeriod === 'daily' ? selectedDate : undefined,
      month: effectivePeriod === 'monthly' ? selectedMonth : undefined,
      year: effectivePeriod === 'yearly' ? selectedYear : undefined,
      startDate: effectivePeriod === 'range' ? startDate : undefined,
      endDate: effectivePeriod === 'range' ? endDate : undefined,
    };
    const cached = readCachedReport("final-sheet", filterParams);
    if (cached) {
      setFinalSheetData(cached);
      setIsLoading(false);
    } else {
      setIsLoading(true);
    }
    const token = getAuthToken();
    if (!token) {
      setIsLoading(false);
      return;
    }
    try {
      let url = `${getApiUrl()}/api/admin/final-sheet?reportType=${effectivePeriod}`;
      if (effectivePeriod === 'daily') url += `&date=${selectedDate}`;
      else if (effectivePeriod === 'monthly') url += `&month=${selectedMonth}`;
      else if (effectivePeriod === 'yearly') url += `&year=${selectedYear}`;
      else if (effectivePeriod === 'range') url += `&startDate=${startDate}&endDate=${endDate}`;

      const res = await fetch(url, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        writeCachedReport("final-sheet", filterParams, data);
        setFinalSheetData(data);
      }
    } catch (err) {
      console.error("Error fetching final sheet:", err);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchDailyReport = async (periodOverride = null) => {
    const effectivePeriod = periodOverride || reportPeriod;
    const filterParams = {
      reportType: effectivePeriod,
      date: effectivePeriod === 'daily' ? selectedDate : undefined,
      month: effectivePeriod === 'monthly' ? selectedMonth : undefined,
      year: effectivePeriod === 'yearly' ? selectedYear : undefined,
      startDate: effectivePeriod === 'range' ? startDate : undefined,
      endDate: effectivePeriod === 'range' ? endDate : undefined,
    };
    const cached = readCachedReport("daily-report", filterParams);
    if (cached) {
      setDailyReportData(cached);
      setIsLoading(false);
    } else {
      setIsLoading(true);
    }
    const token = getAuthToken();
    if (!token) {
      setIsLoading(false);
      return;
    }
    try {
      let url = `${getApiUrl()}/api/admin/daily-report?reportType=${effectivePeriod}`;
      if (effectivePeriod === 'daily') url += `&date=${selectedDate}`;
      else if (effectivePeriod === 'monthly') url += `&month=${selectedMonth}`;
      else if (effectivePeriod === 'yearly') url += `&year=${selectedYear}`;
      else if (effectivePeriod === 'range') url += `&startDate=${startDate}&endDate=${endDate}`;

      const res = await fetch(url, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        writeCachedReport("daily-report", filterParams, data);
        setDailyReportData(data);
      }
    } catch (err) {
      console.error("Error fetching daily report:", err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleClearReport = async () => {
    const periodLabel = reportPeriod === 'daily' ? selectedDate : reportPeriod === 'monthly' ? selectedMonth : selectedYear;
    if (!window.confirm(`Are you sure you want to clear all report data for ${periodLabel}? This cannot be undone.`)) return;

    setIsLoading(true);
    const token = getAuthToken();
    try {
      const res = await fetch(`${getApiUrl()}/api/admin/clear-daily-report`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          date: selectedDate,
          month: selectedMonth,
          year: selectedYear,
          reportType: reportPeriod
        })
      });
      const data = await res.json();
      if (res.ok) {
        alert(data.message);
        fetchDailyReport();
      } else {
        alert(data.error || "Failed to clear data");
      }
    } catch (err) {
      console.error("Error clearing report:", err);
      alert("Error clearing report data");
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetSystem = async () => {
    const confirmation = window.prompt("WARNING: This will permanently delete all user accounts (Admins, Masters, Bettors), bets, transactions, and report ledgers. Type 'RESET' to confirm clean start:");
    if (confirmation !== 'RESET') {
      if (confirmation !== null) alert("Reset cancelled. Confirmation text did not match 'RESET'.");
      return;
    }

    setIsLoading(true);
    const token = getAuthToken();
    try {
      const res = await fetch(`${getApiUrl()}/api/admin/reset-system`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });
      const data = await res.json();
      if (res.ok) {
        alert(data.message);
        fetchDailyReport();
        fetchFinalSheet();
      } else {
        alert(data.error || "Failed to perform system reset");
      }
    } catch (err) {
      console.error("Error resetting system:", err);
      alert("Error performing system reset");
    } finally {
      setIsLoading(false);
    }
  };

  const fetchCommissionReport = async () => {
    const cached = readCachedReport("commission-report", { reportType: "commission" });
    if (cached && Array.isArray(cached)) {
      setCommissionData(cached);
      setIsLoading(false);
    } else {
      setIsLoading(true);
    }
    const token = getAuthToken();
    if (!token) {
      setIsLoading(false);
      return;
    }
    try {
      const res = await fetch(`${getApiUrl()}/api/admin/commission-report`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        writeCachedReport("commission-report", { reportType: "commission" }, data);
        setCommissionData(data);
      }
    } catch (err) {
      console.error("Error fetching commission report:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const token = getAuthToken();
    if (token) prefetchAdminWorkspace(token, { date: selectedDate });
  }, []);

  useEffect(() => {
    if (activeReport === "Final Sheet") {
      if (reportPeriod !== "all") {
        const cached = readCachedReport("final-sheet", { reportType: "all" });
        if (cached) {
          setFinalSheetData(cached);
          setIsLoading(false);
        }
        setReportPeriod("all");
        return;
      }
      fetchFinalSheet("all");
    } else if (activeReport === "Commission Report") {
      fetchCommissionReport();
    } else if (activeReport === "Daily Report") {
      fetchDailyReport();
    }
  }, [activeReport, selectedDate, selectedMonth, selectedYear, reportPeriod, startDate, endDate]);

  // Report filters object to pass to FinalSheet for drill-down
  const reportFiltersObj = {
    reportPeriod,
    selectedDate,
    selectedMonth,
    selectedYear,
    startDate,
    endDate
  };

  const renderReportUI = () => {
    if (isLoading) {
      return (
        <div className="bg-white p-10 text-center border border-gray-300 text-gray-500 rounded-sm animate-pulse">
          Loading report data...
        </div>
      );
    }

    switch (activeReport) {
      case "Daily Report":
        return (
          <div className="flex flex-col gap-4">
            {/* 1. Report Type Selector - Matches bpexch tabs */}
            <div className="bg-white border border-gray-300 shadow-sm rounded-sm">
              <div className="bg-[#f2f2f2] border-b border-gray-300 px-3 py-2 flex items-center font-bold text-gray-800 text-[13px]">
                <Filter size={16} className="mr-2 text-gray-700" />
                Report Type
              </div>
              <div className="p-4 flex flex-wrap gap-2">
                {reportTypes.map(btn => (
                  <button
                    key={btn}
                    onClick={() => setActiveReport(btn)}
                    className={`px-3 py-1.5 text-[12px] font-bold rounded-sm shadow-sm transition-all border ${activeReport === btn
                        ? 'bg-[#1abc9c] border-[#1abc9c] text-white'
                        : 'bg-white border-gray-300 text-gray-700 hover:border-[#1abc9c] hover:text-[#1abc9c]'
                      }`}
                  >
                    {btn}
                  </button>
                ))}
              </div>
            </div>

            {/* 2. Report Filter - Horizontal Bar */}
            <div className="bg-white border border-gray-300 shadow-sm rounded-sm overflow-hidden">
              <div className="bg-[#f2f2f2] border-b border-gray-300 px-3 py-2 font-bold text-gray-800 text-[13px] flex items-center gap-2">
                <Filter size={16} className="text-gray-700" />
                Report Filter
              </div>
              <div className="p-4 flex flex-wrap items-center gap-4">
                <div className="flex bg-white border border-gray-300 rounded overflow-hidden">
                  {['all', 'daily', 'monthly', 'yearly', 'range'].map((p) => (
                    <button
                      key={p}
                      onClick={() => setReportPeriod(p)}
                      className={`px-3 py-1.5 text-[11px] font-bold uppercase transition-colors border-r last:border-r-0 ${reportPeriod === p ? 'bg-[#1abc9c] text-white border-[#1abc9c]' : 'hover:bg-gray-100 text-gray-600 border-gray-300'
                        }`}
                    >
                      {p === 'all' ? 'All Time' : p}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  {reportPeriod === 'daily' && <input type="date" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} className="border border-gray-300 rounded px-2 py-1 text-[12px] outline-none" />}
                  {reportPeriod === 'monthly' && <input type="month" value={selectedMonth} onChange={(e) => setSelectedMonth(e.target.value)} className="border border-gray-300 rounded px-2 py-1 text-[12px] outline-none" />}
                  {reportPeriod === 'yearly' && (
                    <select value={selectedYear} onChange={(e) => setSelectedYear(e.target.value)} className="border border-gray-300 rounded px-2 py-1 text-[12px]">
                      {Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - i).map(y => <option key={y} value={y}>{y}</option>)}
                    </select>
                  )}
                  {reportPeriod === 'range' && (
                    <div className="flex items-center gap-2">
                      <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="border border-gray-300 rounded px-2 py-1 text-[12px]" />
                      <span className="text-gray-400">-</span>
                      <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="border border-gray-300 rounded px-2 py-1 text-[12px]" />
                    </div>
                  )}
                </div>
                <button onClick={fetchDailyReport} className="bg-[#1abc9c] hover:bg-[#16a085] text-white text-[12px] font-bold px-4 py-1 rounded shadow-sm">Submit</button>
                {isResetAllowed && (
                  <button onClick={handleResetSystem} className="ml-auto bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold px-3 py-1 rounded shadow-sm transition-colors flex items-center gap-1">
                    <span>⚠️ Full System Reset (Clean Start)</span>
                  </button>
                )}
              </div>
            </div>

             <FinalSheet data={dailyReportData} title="Daily Report" reportFilters={reportFiltersObj} />
           </div>
         );
 
       case "Final Sheet":
         return <FinalSheet data={finalSheetData} reportFilters={reportFiltersObj} />;


      case "Commission Report":
        return (
          <div className="bg-white border border-gray-300 shadow-sm rounded-sm overflow-hidden">
            <div className="bg-[#f2f2f2] border-b border-gray-300 px-3 py-2 flex items-center font-bold text-gray-800 text-[13px]">
              <List size={16} className="mr-2 text-gray-700" />
              Commission Report
            </div>
            <div className="p-4">
              <div className="mb-4 text-sm text-gray-600 italic">
                All Commission goes to As per share <br />
                (Auto Commission)
              </div>
              <div className="border border-gray-200">
                <table className="w-full text-[12px]">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-200 text-left">
                      <th className="px-3 py-2 font-bold text-gray-700 border-r border-gray-200 uppercase tracking-wider">User Name <span className="text-[10px] ml-1">▲▼</span></th>
                      <th className="px-3 py-2 font-bold text-gray-700 uppercase tracking-wider">Amount <span className="text-[10px] ml-1">▲▼</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {commissionData.length > 0 ? commissionData.map((c, i) => (
                      <tr key={i} className="border-b border-gray-100">
                        <td className="px-3 py-2 border-r border-gray-100 text-blue-600 font-medium">{c.name}</td>
                        <td className="px-3 py-2 font-bold text-green-600">{c.amount.toLocaleString()}</td>
                      </tr>
                    )) : (
                      <tr className="border-b border-gray-100">
                        <td colSpan="2" className="px-3 py-10 text-center text-gray-400 italic">No commission data found for this period</td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[#1abc9c] text-white font-black text-sm">
                      <td className="px-3 py-2.5 border-r border-teal-600 uppercase">Total</td>
                      <td className="px-3 py-2.5">
                        {commissionData.reduce((sum, c) => sum + c.amount, 0).toLocaleString()}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </div>
        );

      default:
        return (
          <div className="bg-white p-10 text-center border border-dashed border-gray-300 text-gray-500 rounded-sm italic">
            This report ({activeReport}) is being prepared and will be available soon.
          </div>
        );
    }
  };

  return (
  <div className="flex flex-col gap-4 max-w-full pb-10">
    {/* Report Type Selector */}
    <div className="bg-white border border-gray-300 shadow-sm rounded-sm">
      <div className="bg-[#f2f2f2] border-b border-gray-300 px-3 py-2 flex items-center font-bold text-gray-800 text-[13px]">
        <Filter size={16} className="mr-2 text-gray-700" />
        Report Type
      </div>
      <div className="p-4 flex flex-wrap gap-2">
        {reportTypes.map(btn => (
          <button
            key={btn}
            onClick={() => setActiveReport(btn)}
            className={`px-3 py-1.5 text-[12px] font-bold rounded-sm shadow-sm transition-all border ${activeReport === btn
                ? 'bg-[#1abc9c] border-[#1abc9c] text-white'
                : 'bg-white border-gray-300 text-gray-700 hover:border-[#1abc9c] hover:text-[#1abc9c]'
              }`}
          >
            {btn}
          </button>
        ))}
      </div>
    </div>

    {/* Dynamic Report Content */}
    {renderReportUI()}

    <div className="text-gray-500 text-[11px] font-bold mt-4 self-center italic">
      Welcome to Betproexchange SuperAdmin Portal.
    </div>
  </div>
);
}
