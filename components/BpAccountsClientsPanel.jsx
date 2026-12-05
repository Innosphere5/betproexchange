"use client";

import React from "react";
import Link from "next/link";
import { BookOpen, Edit2, RotateCcw, ShieldAlert } from "lucide-react";

function formatNumber(val, showPlus = false) {
  const num = Number(val) || 0;
  const formatted = num.toLocaleString();
  if (showPlus && num > 0) return `+${formatted}`;
  return formatted;
}

export default function BpAccountsClientsPanel({
  roleType = "superadmin", // 'superadmin' | 'admin' | 'supermaster' | 'master'
  users = [],
  displayUsers = [],
  currentParentInfo = null,
  breadcrumbs = [],
  isLoading = false,
  balancesLoaded = false,
  isLoadingBalances = false,
  onLoadBalance,
  onDrillDown,
  onInspectLedger,
  onOpenNewUser,
  onOpenCashCredit,
  onOpenEdit,
  onToggleStatus,
  onOpenDelete,
  onOpenSettle,
  onOpenProfitLimits,
  onOpenResetModal,
  isResetAllowed = false,
  quickSearch = "",
  onQuickSearchChange,
  ledgerHref = "/superadmin/account-ledger",
  newUserLabel = "New User",
  showProfitLimits = true,
  showSettleLegend = true,
  defaultPanelTitle = "Clients List | Default",
}) {
  const totalCredit = users.reduce((sum, u) => sum + (Number(u.credit) || 0), 0);
  const totalBalance = users.reduce(
    (sum, u) => sum + (u.balance != null ? Number(u.balance) : Math.max(0, (Number(u.walletBalance) || 0) - (Number(u.credit) || 0))),
    0
  );
  const totalClientPL = users.reduce((sum, u) => sum + (Number(u.clientPL) || 0), 0);
  const totalExposure = users.reduce((sum, u) => sum + (Number(u.exposure) || 0), 0);
  const totalAvailableBalance = users.reduce((sum, u) => sum + (Number(u.availableBalance) || 0), 0);

  const creditReceived = Number(currentParentInfo?.creditReceived ?? currentParentInfo?.credit ?? 0);
  const creditRemaining = creditReceived - totalCredit;
  const parentCash = (Number(currentParentInfo?.walletBalance) || 0) - (Number(currentParentInfo?.credit) || 0);
  const balanceUpline = Number(currentParentInfo?.balanceUpline ?? currentParentInfo?.clientPL ?? 0);
  const plDownline = Number(currentParentInfo?.plDownline ?? currentParentInfo?.sharePL ?? 0);

  const formatRoleLabel = (role) => {
    if (role === "user") return "Bettor";
    if (role === "supermaster") return "SuperMaster";
    if (role === "superadmin") return "SuperAdmin";
    if (role === "master") return "Master";
    if (role === "admin") return "Admin";
    return role || "User";
  };

  const renderUserActions = (item, compact = false) => {
    const canCash = roleType === "master" ? item.role === "user" : true;
    const canSettle = item.allowSettlement !== false && (roleType === "master" ? item.role !== "user" : true);
    const btnSize = compact ? "w-7 h-7" : "w-7 h-7";
    return (
      <div className="flex flex-wrap items-center gap-1">
        {canCash && (
          <button
            onClick={() => onOpenCashCredit(item)}
            className={`bg-[#fbbf24] hover:bg-yellow-500 text-white font-bold p-1 rounded-sm ${btnSize} flex items-center justify-center transition-all hover:scale-105 active:scale-95 cursor-pointer shadow-xs`}
            title="Cash / Credit"
          >
            C
          </button>
        )}
        <button
          onClick={() => onOpenEdit(item)}
          className={`bg-[#1abc9c] hover:bg-[#16a085] text-white p-1 rounded-sm ${btnSize} flex items-center justify-center transition-all hover:scale-105 active:scale-95 cursor-pointer shadow-xs`}
          title="Edit"
        >
          <Edit2 size={13} />
        </button>
        <button
          onClick={() => onInspectLedger(item)}
          className={`bg-[#3b82f6] hover:bg-blue-600 text-white font-bold p-1 rounded-sm ${btnSize} flex items-center justify-center transition-all hover:scale-105 active:scale-95 cursor-pointer shadow-xs`}
          title="Ledger"
        >
          L
        </button>
        {roleType !== "master" && (
          <button
            onClick={() => onToggleStatus(item.username, item.status)}
            className={`font-bold p-1 rounded-sm ${btnSize} flex items-center justify-center text-white transition-all hover:brightness-95 active:scale-95 cursor-pointer shadow-xs ${
              item.status === "inactive" ? "bg-gray-400" : "bg-[#10b981]"
            }`}
            title={item.status === "inactive" ? "InActive (Click to Activate)" : "Active (Click to Deactivate)"}
          >
            A
          </button>
        )}
        <button
          onClick={() => onOpenDelete(item)}
          className={`border border-red-500 text-red-500 hover:bg-red-500 hover:text-white font-bold p-1 rounded-sm ${btnSize} flex items-center justify-center transition-all active:scale-95 cursor-pointer`}
          title="Delete"
        >
          D
        </button>
        {canSettle && (
          <button
            onClick={() => onOpenSettle(item)}
            className={`bg-[#f87171] hover:bg-red-500 text-white font-bold p-1 rounded-sm ${btnSize} flex items-center justify-center shadow-xs transition-all active:scale-95 cursor-pointer`}
            title="Settle P/L Account"
          >
            S
          </button>
        )}
      </div>
    );
  };

  return (
    <div id="clients-list-panel" className="bg-white border border-gray-300 shadow-sm rounded-sm overflow-hidden flex flex-col scroll-mt-4">
      {/* Panel Title Bar */}
      <div className="bg-[#f2f2f2] border-b border-gray-300 px-3 py-2 font-bold text-gray-800 text-[13px] flex items-center justify-between">
        <span>
          {currentParentInfo
            ? `${currentParentInfo.username} - Clients List`
            : defaultPanelTitle}
        </span>
        {breadcrumbs && breadcrumbs.length > 1 && (
          <button
            onClick={() => onDrillDown(breadcrumbs[breadcrumbs.length - 2].username)}
            className="bg-[#1abc9c] hover:bg-[#16a085] text-white text-[11px] font-bold px-2.5 py-0.5 rounded transition-all flex items-center gap-1 shadow-xs cursor-pointer"
          >
            ← Up Level
          </button>
        )}
      </div>

      {/* Breadcrumbs Trail */}
      {breadcrumbs && breadcrumbs.length > 0 && (
        <div className="bg-gray-50 border-b border-gray-200 px-3 py-2 flex flex-wrap items-center gap-2 text-xs font-semibold text-gray-700">
          <span className="text-gray-400 font-bold uppercase text-[10px]">Hierarchy:</span>
          {breadcrumbs.map((b, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            return (
              <React.Fragment key={b._id || b.username}>
                {idx > 0 && <span className="text-gray-300 font-bold">/</span>}
                {isLast ? (
                  <span className="text-[#1abc9c] font-bold underline bg-teal-50 px-2 py-0.5 rounded">
                    {b.username} ({formatRoleLabel(b.role)})
                  </span>
                ) : (
                  <button
                    onClick={() => onDrillDown(b.username)}
                    className="text-blue-600 hover:text-blue-800 hover:underline transition-colors bg-white px-2 py-0.5 rounded border border-gray-200 shadow-xs cursor-pointer"
                  >
                    {b.username} ({formatRoleLabel(b.role)})
                  </button>
                )}
              </React.Fragment>
            );
          })}
        </div>
      )}

      {/* BPExch Summary Bar (Masked to 0 until Load Balance is tapped) */}
      <div className="border-b border-gray-200 overflow-x-auto">
        {!balancesLoaded ? (
          <table className="w-full text-xs sm:text-sm font-bold text-left min-w-[420px]">
            <thead>
              <tr className="bg-white border-b border-gray-200">
                <th className="px-3 sm:px-4 py-2 text-gray-800 border-r border-gray-100">Credit Remaining</th>
                <th className="px-3 sm:px-4 py-2 text-gray-800 border-r border-gray-100">Cash</th>
                <th className="px-3 sm:px-4 py-2 text-gray-800 border-r border-gray-100">P/L Downline</th>
                <th className="px-3 sm:px-4 py-2 text-gray-800">Users</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="px-3 sm:px-4 py-2.5 text-green-700 border-r border-gray-100">0</td>
                <td className="px-3 sm:px-4 py-2.5 text-green-700 border-r border-gray-100">0</td>
                <td className="px-3 sm:px-4 py-2.5 text-green-700 border-r border-gray-100">0</td>
                <td className="px-3 sm:px-4 py-2.5 text-gray-800">{users.length}</td>
              </tr>
            </tbody>
          </table>
        ) : (
          <table className="w-full text-xs sm:text-sm font-bold text-left min-w-[600px]">
            <thead>
              <tr className="bg-white border-b border-gray-200">
                <th className="px-3 sm:px-4 py-2 text-gray-800 border-r border-gray-100">Credit Received</th>
                <th className="px-3 sm:px-4 py-2 text-gray-800 border-r border-gray-100">Credit Remaining</th>
                <th className="px-3 sm:px-4 py-2 text-gray-800 border-r border-gray-100">Cash</th>
                <th className="px-3 sm:px-4 py-2 text-gray-800 border-r border-gray-100">P/L Downline</th>
                <th className="px-3 sm:px-4 py-2 text-gray-800 border-r border-gray-100">Balance Upline</th>
                <th className="px-3 sm:px-4 py-2 text-gray-800">Users</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="px-3 sm:px-4 py-2.5 text-green-700 border-r border-gray-100">
                  {creditReceived.toLocaleString()}
                </td>
                <td className={`px-3 sm:px-4 py-2.5 border-r border-gray-100 ${creditRemaining >= 0 ? "text-green-700" : "text-red-600"}`}>
                  {creditRemaining.toLocaleString()}
                </td>
                <td className={`px-3 sm:px-4 py-2.5 border-r border-gray-100 ${parentCash >= 0 ? "text-green-700" : "text-red-600"}`}>
                  {parentCash.toLocaleString()}
                </td>
                <td className={`px-3 sm:px-4 py-2.5 border-r border-gray-100 ${plDownline >= 0 ? "text-green-700" : "text-red-600"}`}>
                  {plDownline.toLocaleString()}
                </td>
                <td className={`px-3 sm:px-4 py-2.5 border-r border-gray-100 ${balanceUpline >= 0 ? "text-green-700" : "text-red-600"}`}>
                  {balanceUpline.toLocaleString()}
                </td>
                <td className="px-3 sm:px-4 py-2.5 text-gray-800">{users.length}</td>
              </tr>
            </tbody>
          </table>
        )}
      </div>

      {/* Action Toolbar & Legend */}
      <div className="px-3 sm:px-4 py-3 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={onOpenNewUser}
            className="bg-[#00a65a] hover:bg-[#008d4c] text-white px-3 py-1.5 text-xs sm:text-sm font-semibold rounded-sm shadow-xs transition-all cursor-pointer"
          >
            {newUserLabel}
          </button>
          <Link
            href={ledgerHref}
            className="bg-[#00a65a] hover:bg-[#008d4c] text-white px-3 py-1.5 text-xs sm:text-sm font-semibold rounded-sm flex items-center gap-1 shadow-xs transition-all"
          >
            <BookOpen size={15} />
            Account Ledger
          </Link>
          {showProfitLimits && onOpenProfitLimits && (
            <button
              onClick={onOpenProfitLimits}
              className="bg-[#1abc9c] hover:bg-[#16a085] text-white px-3 py-1.5 text-xs sm:text-sm font-semibold rounded-sm flex items-center gap-1 shadow-xs transition-all cursor-pointer"
            >
              <ShieldAlert size={15} />
              Profit Limits
            </button>
          )}
          {isResetAllowed && onOpenResetModal && (
            <button
              onClick={onOpenResetModal}
              className="bg-red-600 hover:bg-red-700 text-white px-3 py-1.5 text-xs sm:text-sm font-semibold rounded-sm flex items-center gap-1 shadow-xs transition-all cursor-pointer"
            >
              <RotateCcw size={15} />
              System Reset
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[10px] sm:text-xs font-bold text-gray-600">
          <span className="flex items-center gap-1">
            <span className="bg-[#fbbf24] text-white px-1.5 py-0.5 rounded-sm">C</span> Cash / Credit
          </span>
          <span className="flex items-center gap-1">
            <span className="bg-[#1abc9c] text-white px-1.5 py-0.5 rounded-sm"><Edit2 size={11} /></span> Edit
          </span>
          <span className="flex items-center gap-1">
            <span className="bg-[#3b82f6] text-white px-1.5 py-0.5 rounded-sm">L</span> Ledger
          </span>
          {roleType !== "master" && (
            <span className="flex items-center gap-1">
              <span className="bg-[#10b981] text-white px-1.5 py-0.5 rounded-sm">A</span> Active
            </span>
          )}
          <span className="flex items-center gap-1">
            <span className="border border-red-400 text-red-500 bg-white px-1.5 py-0.5 rounded-sm">D</span> InActive
          </span>
          {showSettleLegend && (
            <span className="flex items-center gap-1">
              <span className="bg-[#f87171] text-white px-1.5 py-0.5 rounded-sm">S</span> Settle
            </span>
          )}
        </div>
      </div>

      {/* BPExch Right-Aligned Quick Search Bar */}
      {typeof onQuickSearchChange === "function" && (
        <div className="px-3 sm:px-4 pb-2 flex justify-end items-center gap-2">
          <span className="text-xs sm:text-sm text-gray-700 font-medium">Search:</span>
          <input
            type="text"
            value={quickSearch}
            onChange={(e) => onQuickSearchChange(e.target.value)}
            placeholder="Filter table..."
            className="border border-gray-300 rounded-sm px-2.5 py-1 w-40 sm:w-48 text-xs sm:text-sm focus:outline-none focus:border-[#00a65a]"
          />
        </div>
      )}

      {/* Desktop View (BPExch Exact Table Layout) */}
      <div className="overflow-x-auto hidden md:block">
        {!balancesLoaded && (
          <div className="bg-[#00a65a] px-4 py-2 flex items-center justify-between">
            <button
              type="button"
              onClick={onLoadBalance}
              disabled={isLoadingBalances}
              className="bg-[#fbbf24] hover:bg-yellow-500 disabled:opacity-70 text-gray-900 text-xs font-bold px-3 py-1.5 rounded-sm cursor-pointer transition-all active:scale-95 shadow-xs"
            >
              {isLoadingBalances ? "Loading Balance..." : "Load Balance"}
            </button>
          </div>
        )}

        <table className="w-full text-sm text-left border-collapse border-b border-gray-200">
          <thead>
            {balancesLoaded && (
              <tr className="bg-[#00a65a] text-white font-bold">
                <td className="px-4 py-2.5 border-r border-emerald-600/40">Total</td>
                <td className="px-4 py-2.5 border-r border-emerald-600/40"></td>
                <td className="px-4 py-2.5 border-r border-emerald-600/40">{totalCredit.toLocaleString()}</td>
                <td className="px-4 py-2.5 border-r border-emerald-600/40">{totalBalance.toLocaleString()}</td>
                <td className="px-4 py-2.5 border-r border-emerald-600/40">{totalClientPL.toLocaleString()}</td>
                <td className="px-4 py-2.5 border-r border-emerald-600/40"></td>
                <td className="px-4 py-2.5 border-r border-emerald-600/40">{totalExposure.toLocaleString()}</td>
                <td className="px-4 py-2.5 border-r border-emerald-600/40">{totalAvailableBalance.toLocaleString()}</td>
                <td className="px-4 py-2.5"></td>
              </tr>
            )}
            <tr className="bg-white border-b border-gray-200">
              <th className="px-4 py-2.5 font-bold text-gray-800 border-r border-gray-200">Username</th>
              <th className="px-4 py-2.5 font-bold text-gray-800 border-r border-gray-200">Type</th>
              <th className="px-4 py-2.5 font-bold text-gray-800 border-r border-gray-200">Credit</th>
              <th className="px-4 py-2.5 font-bold text-gray-800 border-r border-gray-200">Balance</th>
              <th className="px-4 py-2.5 font-bold text-gray-800 border-r border-gray-200">Client (P/L)</th>
              <th className="px-4 py-2.5 font-bold text-gray-800 border-r border-gray-200">Share</th>
              <th className="px-4 py-2.5 font-bold text-gray-800 border-r border-gray-200">Exposure</th>
              <th className="px-4 py-2.5 font-bold text-gray-800 border-r border-gray-200">Available Balance</th>
              <th className="px-4 py-2.5 font-bold text-gray-800">Options</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && displayUsers.length === 0 ? (
              <tr>
                <td colSpan="9" className="p-10 text-center text-gray-500">Loading accounts...</td>
              </tr>
            ) : displayUsers.length === 0 ? (
              <tr>
                <td colSpan="9" className="p-10 text-center text-gray-500 font-medium">No users found.</td>
              </tr>
            ) : (
              displayUsers.map((item) => {
                const displayBal = item.balance != null
                  ? Number(item.balance)
                  : Math.max(0, (Number(item.walletBalance) || 0) - (Number(item.credit) || 0));
                const clientPLVal = Number(item.clientPL) || 0;
                const expVal = Number(item.exposure) || 0;
                const availVal = Number(item.availableBalance) || 0;
                const isAgent = item.role !== "user";

                return (
                  <tr key={item._id || item.username} className="border-b border-gray-200 hover:bg-gray-50 transition-colors text-gray-800 font-medium">
                    <td className="px-4 py-2 border-r border-gray-200 font-bold">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {isAgent ? (
                            <button
                              onClick={() => onDrillDown(item.username)}
                              className={`hover:underline font-bold text-left inline-flex items-center gap-1 transition-colors cursor-pointer ${
                                item.status === "inactive" ? "text-red-500 line-through opacity-60" : "text-[#00a65a] hover:text-[#008d4c]"
                              }`}
                              title={`Click to view ${item.username}'s client accounts`}
                            >
                              <span>{item.username}</span>
                              <span className="text-[10px] bg-emerald-50 text-emerald-700 px-1.5 py-0.5 rounded border border-emerald-200">
                                ↳ ({item.downlineCount || 0})
                              </span>
                            </button>
                          ) : (
                            <span className={item.status === "inactive" ? "text-red-500 line-through opacity-60" : "text-gray-900"}>
                              {item.username}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onInspectLedger(item)}
                          className="text-[10px] bg-gray-800 hover:bg-blue-600 text-white w-4 h-4 rounded-full inline-flex items-center justify-center cursor-pointer transition-colors shadow-xs shrink-0"
                          title="View Balance Report"
                        >
                          i
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-2 border-r border-gray-200 font-semibold text-gray-700">
                      {formatRoleLabel(item.role)}
                    </td>
                    <td className="px-4 py-2 border-r border-gray-200 font-bold text-gray-700">
                      {balancesLoaded ? (Number(item.credit) || 0).toLocaleString() : "-"}
                    </td>
                    <td className="px-4 py-2 border-r border-gray-200 font-bold text-gray-700">
                      {balancesLoaded ? displayBal.toLocaleString() : "-"}
                    </td>
                    <td className="px-4 py-2 border-r border-gray-200 font-bold">
                      {balancesLoaded ? (
                        <span className={clientPLVal >= 0 ? "text-green-700" : "text-red-600"}>
                          {clientPLVal.toLocaleString()}
                        </span>
                      ) : (
                        <span className="text-gray-500">-</span>
                      )}
                    </td>
                    <td className="px-4 py-2 border-r border-gray-200 font-bold text-gray-700">
                      {balancesLoaded ? (isAgent ? `${item.share || 0}` : "-") : "-"}
                    </td>
                    <td className="px-4 py-2 border-r border-gray-200 font-bold">
                      {balancesLoaded ? (
                        <span className={expVal < 0 ? "text-red-600" : "text-gray-700"}>
                          {expVal.toLocaleString()}
                        </span>
                      ) : (
                        <span className="text-gray-500">-</span>
                      )}
                    </td>
                    <td className="px-4 py-2 border-r border-gray-200 font-bold">
                      {balancesLoaded ? (
                        <span className={availVal >= 0 ? "text-green-700" : "text-red-600"}>
                          {availVal.toLocaleString()}
                        </span>
                      ) : (
                        <span className="text-gray-500">-</span>
                      )}
                    </td>
                    <td className="px-4 py-2">{renderUserActions(item)}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile View (BPExch Table Layout with Load Balance / Totals) */}
      <div className="md:hidden overflow-x-auto">
        {!balancesLoaded ? (
          <div className="bg-[#00a65a] px-3 py-2 flex items-center justify-between">
            <button
              type="button"
              onClick={onLoadBalance}
              disabled={isLoadingBalances}
              className="bg-[#fbbf24] hover:bg-yellow-500 disabled:opacity-70 text-gray-900 text-xs font-bold px-3 py-1.5 rounded-sm cursor-pointer transition-all active:scale-95 shadow-xs"
            >
              {isLoadingBalances ? "Loading Balance..." : "Load Balance"}
            </button>
            <span className="text-[11px] font-bold text-white">Tap to view balances</span>
          </div>
        ) : (
          <div className="bg-[#00a65a] text-white px-3 py-2 text-[11px] font-bold grid grid-cols-3 gap-1.5 border-b border-emerald-600">
            <div>Total Credit: {totalCredit.toLocaleString()}</div>
            <div>Balance: {totalBalance.toLocaleString()}</div>
            <div>P/L: {formatNumber(totalClientPL, true)}</div>
            <div>Exp: {totalExposure.toLocaleString()}</div>
            <div className="col-span-2">Avail: {totalAvailableBalance.toLocaleString()}</div>
          </div>
        )}

        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="bg-white border-b border-gray-200 text-gray-800">
              <th className="px-3 py-2 text-left font-bold border-r border-gray-200">Username</th>
              <th className="px-3 py-2 text-right font-bold">Credit</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && displayUsers.length === 0 ? (
              <tr>
                <td colSpan="2" className="p-10 text-center text-gray-500">Loading accounts...</td>
              </tr>
            ) : displayUsers.length === 0 ? (
              <tr>
                <td colSpan="2" className="p-10 text-center text-gray-500 font-medium">No users found.</td>
              </tr>
            ) : (
              displayUsers.map((item) => {
                const displayBal = item.balance != null
                  ? Number(item.balance)
                  : Math.max(0, (Number(item.walletBalance) || 0) - (Number(item.credit) || 0));
                const clientPLVal = Number(item.clientPL) || 0;
                const expVal = Number(item.exposure) || 0;
                const availVal = Number(item.availableBalance) || 0;
                const isAgent = item.role !== "user";

                return (
                  <tr key={item._id || item.username} className="border-b border-gray-200">
                    <td className="p-3 border-r border-gray-200 align-top">
                      <div className={`font-bold text-[15px] mb-2 flex items-center justify-between flex-wrap gap-1 ${
                        item.status === "inactive" ? "text-red-500 line-through opacity-60" : "text-gray-900"
                      }`}>
                        <div className="flex items-center flex-wrap gap-1">
                          {isAgent ? (
                            <button
                              onClick={() => onDrillDown(item.username)}
                              className="text-[#00a65a] hover:underline font-bold text-left inline-flex items-center gap-1 cursor-pointer"
                            >
                              <span>{item.username}</span>
                              <span className="text-[10px] bg-emerald-50 text-emerald-700 px-1.5 py-0.5 rounded border border-emerald-200">
                                ↳ ({item.downlineCount || 0})
                              </span>
                            </button>
                          ) : (
                            <span>{item.username}</span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onInspectLedger(item)}
                          className="text-[10px] bg-gray-800 hover:bg-blue-600 text-white w-4 h-4 rounded-full inline-flex items-center justify-center cursor-pointer transition-colors no-underline"
                          title="View Balance Report"
                        >
                          i
                        </button>
                      </div>
                      <ul className="space-y-1.5 text-gray-700 text-[13px] font-medium">
                        <li className="flex items-center gap-2">
                          <span className="w-1.5 h-1.5 bg-gray-900 rounded-full"></span>
                          <span>Type</span>
                          <span className="font-bold text-gray-900">{formatRoleLabel(item.role)}</span>
                        </li>
                        <li className="flex items-center gap-2">
                          <span className="w-1.5 h-1.5 bg-gray-900 rounded-full"></span>
                          <span>Balance</span>
                          <span className="font-bold text-gray-900">
                            {balancesLoaded ? displayBal.toLocaleString() : "-"}
                          </span>
                        </li>
                        <li className="flex items-center gap-2">
                          <span className="w-1.5 h-1.5 bg-gray-900 rounded-full"></span>
                          <span>Client (P/L)</span>
                          {balancesLoaded ? (
                            <span className={`font-bold ${clientPLVal >= 0 ? "text-green-700" : "text-red-600"}`}>
                              {clientPLVal.toLocaleString()}
                            </span>
                          ) : (
                            <span className="font-bold text-gray-500">-</span>
                          )}
                        </li>
                        <li className="flex items-center gap-2">
                          <span className="w-1.5 h-1.5 bg-gray-900 rounded-full"></span>
                          <span>Share</span>
                          <span className="font-bold text-gray-900">
                            {balancesLoaded ? (isAgent ? `${item.share || 0}` : "-") : "-"}
                          </span>
                        </li>
                        <li className="flex items-center gap-2">
                          <span className="w-1.5 h-1.5 bg-gray-900 rounded-full"></span>
                          <span>Exposure</span>
                          <span className={`font-bold ${balancesLoaded && expVal < 0 ? "text-red-600" : "text-gray-900"}`}>
                            {balancesLoaded ? expVal.toLocaleString() : "-"}
                          </span>
                        </li>
                        <li className="flex items-center gap-2">
                          <span className="w-1.5 h-1.5 bg-gray-900 rounded-full"></span>
                          <span>Available Balance</span>
                          {balancesLoaded ? (
                            <span className={`font-bold ${availVal >= 0 ? "text-green-700" : "text-red-600"}`}>
                              {availVal.toLocaleString()}
                            </span>
                          ) : (
                            <span className="font-bold text-gray-500">-</span>
                          )}
                        </li>
                        <li className="flex items-center gap-2 pt-1">
                          <span className="w-1.5 h-1.5 bg-gray-900 rounded-full"></span>
                          <span>Options</span>
                          {renderUserActions(item, true)}
                        </li>
                      </ul>
                    </td>
                    <td className="p-3 align-top text-gray-800 font-bold text-[15px] text-right">
                      {balancesLoaded ? (Number(item.credit) || 0).toLocaleString() : "-"}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
