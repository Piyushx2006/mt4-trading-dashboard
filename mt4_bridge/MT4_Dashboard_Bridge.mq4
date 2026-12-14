//+------------------------------------------------------------------+
//|                                        MT4_Dashboard_Bridge.mq4  |
//|         Read-Only Companion Data Bridge for MT4 Trading Terminal |
//|     Does NOT place, modify, or interfere with any EA orders.     |
//+------------------------------------------------------------------+
#property copyright "MT4 Institutional Trading Dashboard"
#property version   "1.00"
#property strict
#property description "Read-only companion EA exporting live MT4 account, positions, and history."

//--- Bridge Configuration
input string   InpBackendUrl        = "http://127.0.0.1:8010/api/v1/bridge/ingest"; // Backend HTTP Ingest URL
input string   InpBridgeToken       = "mt4-local-bridge-secret-2026";               // Shared Auth Token (X-Bridge-Token)
input bool     InpEnableHttpPush    = true;   // Enable HTTP WebRequest push (requires URL whitelist)
input bool     InpEnableFileBridge  = true;   // Enable Zero-Config Atomic File Bridge (MQL4/Files & Common/Files)
input int      InpTimerIntervalMs   = 500;    // Live sync interval (milliseconds)
input int      InpHistorySyncSec    = 5;      // Full history re-check interval (seconds)
input int      InpMaxHistoryOrders  = 2000;   // Max closed trades to export per full sync
input string   InpMonitoredEaName   = "GOLD_MT4"; // Primary EA name for identification
input int      InpMagicEngineA      = 7799;   // Primary EA Magic Number A
input int      InpMagicEngineB      = 9977;   // Primary EA Magic Number B

//--- Internal State
datetime g_lastHistorySync     = 0;
int      g_lastHistoryTotal    = -1;
int      g_lastOpenTotal       = -1;
bool     g_wasConnected        = false;
bool     g_httpBlockedWarned   = false;
string   g_pendingEventsJson   = "";
int      g_seq                 = 0;

//+------------------------------------------------------------------+
//| Escape string for valid JSON output                              |
//+------------------------------------------------------------------+
string JsonEscape(string s)
{
   StringReplace(s, "\\", "\\\\");
   StringReplace(s, "\"", "\\\"");
   StringReplace(s, "\r", "\\r");
   StringReplace(s, "\n", "\\n");
   StringReplace(s, "\t", "\\t");
   return s;
}

//+------------------------------------------------------------------+
//| Format datetime to ISO-8601 UTC/Server string or epoch           |
//+------------------------------------------------------------------+
string SafeDouble(double val, int digits)
{
   if(!MathIsValidNumber(val)) return "0";
   return DoubleToString(val, digits);
}

//+------------------------------------------------------------------+
//| Queue an internal bridge lifecycle event                         |
//+------------------------------------------------------------------+
void QueueBridgeEvent(string eventType, string message)
{
   string item = StringFormat(
      "{\"event_type\":\"%s\",\"timestamp\":%d,\"message\":\"%s\"}",
      JsonEscape(eventType),
      (int)TimeGMT(),
      JsonEscape(message)
   );
   if(StringLen(g_pendingEventsJson) > 0)
      g_pendingEventsJson += ",";
   g_pendingEventsJson += item;
}

//+------------------------------------------------------------------+
//| Expert initialization function                                   |
//+------------------------------------------------------------------+
int OnInit()
{
   g_wasConnected     = IsConnected();
   g_lastHistoryTotal = -1;
   g_lastOpenTotal    = -1;
   g_lastHistorySync  = 0;
   g_httpBlockedWarned = false;

   FolderCreate("mt4_bridge", 0);
   FolderCreate("mt4_bridge", FILE_COMMON);

   QueueBridgeEvent("bridge_initialized",
      StringFormat("MT4_Dashboard_Bridge attached on %s (M%d) | Account #%d (%s)",
                   Symbol(), Period(), AccountNumber(), AccountServer()));

   int interval = InpTimerIntervalMs;
   if(interval < 200) interval = 200;
   if(interval > 10000) interval = 10000;
   EventSetMillisecondTimer(interval);

   // Immediate first snapshot (file + optional http)
   PublishSnapshot(true);

   Print("MT4_Dashboard_Bridge initialized (read-only). Symbol=", Symbol(),
         " Period=M", Period(), " Account=", AccountNumber());
   return(INIT_SUCCEEDED);
}

//+------------------------------------------------------------------+
//| Expert deinitialization function                                 |
//+------------------------------------------------------------------+
void OnDeinit(const int reason)
{
   EventKillTimer();
   QueueBridgeEvent("bridge_deinitialized",
      StringFormat("MT4_Dashboard_Bridge removed from %s (reason=%d)", Symbol(), reason));
   PublishSnapshot(false);
   Print("MT4_Dashboard_Bridge deinitialized. Reason=", reason);
}

//+------------------------------------------------------------------+
//| Expert tick function                                             |
//+------------------------------------------------------------------+
void OnTick()
{
   // Push immediately when open order count changes on tick
   if(OrdersTotal() != g_lastOpenTotal || OrdersHistoryTotal() != g_lastHistoryTotal)
   {
      PublishSnapshot(OrdersHistoryTotal() != g_lastHistoryTotal);
   }
}

//+------------------------------------------------------------------+
//| Timer function (runs even when market is closed / no ticks)      |
//+------------------------------------------------------------------+
void OnTimer()
{
   bool nowConnected = IsConnected();
   if(nowConnected != g_wasConnected)
   {
      if(nowConnected)
         QueueBridgeEvent("connection_restored", "MT4 terminal reconnected to broker server " + AccountServer());
      else
         QueueBridgeEvent("connection_lost", "MT4 terminal lost connection to broker server " + AccountServer());
      g_wasConnected = nowConnected;
   }

   bool forceHistory = false;
   if(OrdersHistoryTotal() != g_lastHistoryTotal)
      forceHistory = true;
   else if((TimeLocal() - g_lastHistorySync) >= InpHistorySyncSec)
      forceHistory = true;

   PublishSnapshot(forceHistory);
}

//+------------------------------------------------------------------+
//| Build open positions JSON array                                  |
//+------------------------------------------------------------------+
string BuildOpenPositionsJson()
{
   string arr = "[";
   bool first = true;
   int total = OrdersTotal();

   for(int i = 0; i < total; i++)
   {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES))
         continue;

      int type = OrderType();
      if(type != OP_BUY && type != OP_SELL)
         continue;

      string sym = OrderSymbol();
      int digits = (int)MarketInfo(sym, MODE_DIGITS);
      if(digits <= 0 || digits > 8) digits = 5;

      double curPrice = (type == OP_BUY) ? MarketInfo(sym, MODE_BID) : MarketInfo(sym, MODE_ASK);
      if(curPrice <= 0.0) curPrice = OrderClosePrice();

      double profit = OrderProfit();
      double swap   = OrderSwap();
      double comm   = OrderCommission();
      double net    = profit + swap + comm;
      double contractSize = MarketInfo(sym, MODE_LOTSIZE);
      double tickValue    = MarketInfo(sym, MODE_TICKVALUE);
      double tickSize     = MarketInfo(sym, MODE_TICKSIZE);

      string typeStr = (type == OP_BUY) ? "BUY" : "SELL";

      string item = StringFormat(
         "{\"ticket\":%d,\"symbol\":\"%s\",\"order_type\":\"%s\",\"lots\":%s,"
         "\"open_price\":%s,\"current_price\":%s,\"sl\":%s,\"tp\":%s,"
         "\"profit\":%s,\"swap\":%s,\"commission\":%s,\"net_profit\":%s,"
         "\"open_time\":%d,\"magic\":%d,\"comment\":\"%s\","
         "\"digits\":%d,\"contract_size\":%s,\"tick_value\":%s,\"tick_size\":%s}",
         OrderTicket(),
         JsonEscape(sym),
         typeStr,
         SafeDouble(OrderLots(), 2),
         SafeDouble(OrderOpenPrice(), digits),
         SafeDouble(curPrice, digits),
         SafeDouble(OrderStopLoss(), digits),
         SafeDouble(OrderTakeProfit(), digits),
         SafeDouble(profit, 2),
         SafeDouble(swap, 2),
         SafeDouble(comm, 2),
         SafeDouble(net, 2),
         (int)OrderOpenTime(),
         OrderMagicNumber(),
         JsonEscape(OrderComment()),
         digits,
         SafeDouble(contractSize, 2),
         SafeDouble(tickValue, 5),
         SafeDouble(tickSize, 6)
      );

      if(!first) arr += ",";
      arr += item;
      first = false;
   }

   arr += "]";
   return arr;
}

//+------------------------------------------------------------------+
//| Count pending orders separately                                  |
//+------------------------------------------------------------------+
int CountPendingOrders()
{
   int count = 0;
   int total = OrdersTotal();
   for(int i = 0; i < total; i++)
   {
      if(OrderSelect(i, SELECT_BY_POS, MODE_TRADES))
      {
         int t = OrderType();
         if(t != OP_BUY && t != OP_SELL) count++;
      }
   }
   return count;
}

//+------------------------------------------------------------------+
//| Build closed trade history JSON array                            |
//+------------------------------------------------------------------+
string BuildClosedTradesJson()
{
   string arr = "[";
   bool first = true;
   int total = OrdersHistoryTotal();
   int startIdx = 0;
   if(total > InpMaxHistoryOrders)
      startIdx = total - InpMaxHistoryOrders;

   for(int i = startIdx; i < total; i++)
   {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_HISTORY))
         continue;

      int type = OrderType();
      if(type != OP_BUY && type != OP_SELL)
         continue;

      string sym = OrderSymbol();
      int digits = (int)MarketInfo(sym, MODE_DIGITS);
      if(digits <= 0 || digits > 8) digits = 5;

      double profit = OrderProfit();
      double swap   = OrderSwap();
      double comm   = OrderCommission();
      double net    = profit + swap + comm;
      string typeStr = (type == OP_BUY) ? "BUY" : "SELL";

      string item = StringFormat(
         "{\"ticket\":%d,\"symbol\":\"%s\",\"order_type\":\"%s\",\"lots\":%s,"
         "\"open_price\":%s,\"close_price\":%s,\"sl\":%s,\"tp\":%s,"
         "\"profit\":%s,\"swap\":%s,\"commission\":%s,\"net_profit\":%s,"
         "\"open_time\":%d,\"close_time\":%d,\"magic\":%d,\"comment\":\"%s\",\"digits\":%d}",
         OrderTicket(),
         JsonEscape(sym),
         typeStr,
         SafeDouble(OrderLots(), 2),
         SafeDouble(OrderOpenPrice(), digits),
         SafeDouble(OrderClosePrice(), digits),
         SafeDouble(OrderStopLoss(), digits),
         SafeDouble(OrderTakeProfit(), digits),
         SafeDouble(profit, 2),
         SafeDouble(swap, 2),
         SafeDouble(comm, 2),
         SafeDouble(net, 2),
         (int)OrderOpenTime(),
         (int)OrderCloseTime(),
         OrderMagicNumber(),
         JsonEscape(OrderComment()),
         digits
      );

      if(!first) arr += ",";
      arr += item;
      first = false;
   }

   arr += "]";
   return arr;
}

//+------------------------------------------------------------------+
//| Write snapshot atomically to MQL4/Files and Common/Files         |
//+------------------------------------------------------------------+
void WriteSnapshotFile(string json, bool useCommon)
{
   int flags = FILE_WRITE | FILE_TXT | FILE_ANSI;
   if(useCommon) flags |= FILE_COMMON;

   string tmpPath   = "mt4_bridge\\snapshot.tmp";
   string finalPath = "mt4_bridge\\snapshot.json";

   int handle = FileOpen(tmpPath, flags);
   if(handle == INVALID_HANDLE)
      return;

   FileWriteString(handle, json);
   FileClose(handle);

   int moveFlags = useCommon ? (FILE_COMMON | FILE_REWRITE) : FILE_REWRITE;
   int srcFlags  = useCommon ? FILE_COMMON : 0;
   FileMove(tmpPath, srcFlags, finalPath, moveFlags);
}

//+------------------------------------------------------------------+
//| Push snapshot via HTTP WebRequest                                |
//+------------------------------------------------------------------+
void PushHttpSnapshot(string json)
{
   char post[];
   char result[];
   string resultHeaders;
   int len = StringToCharArray(json, post, 0, WHOLE_ARRAY, CP_UTF8);
   if(len > 0)
      ArrayResize(post, len - 1); // strip null terminator

   string headers = "Content-Type: application/json\r\nX-Bridge-Token: " + InpBridgeToken + "\r\n";

   ResetLastError();
   int status = WebRequest("POST", InpBackendUrl, headers, 1500, post, result, resultHeaders);
   if(status == -1)
   {
      int err = GetLastError();
      if((err == 4060 || err == 4014) && !g_httpBlockedWarned)
      {
         Print("MT4_Dashboard_Bridge: WebRequest URL not whitelisted in MT4 Options (err=", err,
               "). Continuing via Zero-Config File Bridge.");
         g_httpBlockedWarned = true;
      }
   }
}

//+------------------------------------------------------------------+
//| Build full JSON payload and dispatch over enabled transports     |
//+------------------------------------------------------------------+
void PublishSnapshot(bool includeHistory)
{
   g_seq++;
   g_lastOpenTotal = OrdersTotal();

   double marginLevel = AccountInfoDouble(ACCOUNT_MARGIN_LEVEL);
   double balance     = AccountBalance();
   double equity      = AccountEquity();
   double floating    = AccountProfit();
   double margin      = AccountMargin();
   double freeMargin  = AccountFreeMargin();

   string openJson = BuildOpenPositionsJson();
   string histJson = "null";
   if(includeHistory)
   {
      histJson = BuildClosedTradesJson();
      g_lastHistoryTotal = OrdersHistoryTotal();
      g_lastHistorySync  = TimeLocal();
   }

   string eventsJson = "[" + g_pendingEventsJson + "]";
   g_pendingEventsJson = "";

   string accountJson = StringFormat(
      "{\"account_number\":\"%d\",\"account_name\":\"%s\",\"broker\":\"%s\","
      "\"server\":\"%s\",\"currency\":\"%s\",\"leverage\":%d,"
      "\"is_demo\":%s,\"trade_allowed\":%s,\"connected\":%s,"
      "\"balance\":%s,\"equity\":%s,\"floating_pnl\":%s,"
      "\"margin\":%s,\"free_margin\":%s,\"margin_level\":%s,"
      "\"credit\":%s,\"stopout_level\":%d,\"stopout_mode\":%d,"
      "\"pending_orders\":%d}",
      AccountNumber(),
      JsonEscape(AccountName()),
      JsonEscape(AccountCompany()),
      JsonEscape(AccountServer()),
      JsonEscape(AccountCurrency()),
      AccountLeverage(),
      IsDemo() ? "true" : "false",
      IsTradeAllowed() ? "true" : "false",
      IsConnected() ? "true" : "false",
      SafeDouble(balance, 2),
      SafeDouble(equity, 2),
      SafeDouble(floating, 2),
      SafeDouble(margin, 2),
      SafeDouble(freeMargin, 2),
      SafeDouble(marginLevel, 2),
      SafeDouble(AccountCredit(), 2),
      AccountStopoutLevel(),
      AccountStopoutMode(),
      CountPendingOrders()
   );

   string terminalJson = StringFormat(
      "{\"chart_symbol\":\"%s\",\"chart_period\":%d,\"terminal_build\":%d,"
      "\"ping_ms\":%d,\"experts_enabled\":%s,\"dlls_allowed\":%s,"
      "\"data_path\":\"%s\",\"monitored_ea\":\"%s\",\"magic_a\":%d,\"magic_b\":%d}",
      JsonEscape(Symbol()),
      Period(),
      TerminalInfoInteger(TERMINAL_BUILD),
      TerminalInfoInteger(TERMINAL_PING_LAST),
      TerminalInfoInteger(TERMINAL_TRADE_ALLOWED) ? "true" : "false",
      TerminalInfoInteger(TERMINAL_DLLS_ALLOWED) ? "true" : "false",
      JsonEscape(TerminalInfoString(TERMINAL_DATA_PATH)),
      JsonEscape(InpMonitoredEaName),
      InpMagicEngineA,
      InpMagicEngineB
   );

   string payload = "{\"schema_version\":1,\"bridge_version\":\"1.0.0\",\"seq\":"
      + IntegerToString(g_seq)
      + ",\"sent_at_utc\":" + IntegerToString((int)TimeGMT())
      + ",\"server_time\":" + IntegerToString((int)TimeCurrent())
      + ",\"history_included\":" + (includeHistory ? "true" : "false")
      + ",\"history_total_count\":" + IntegerToString(OrdersHistoryTotal())
      + ",\"account\":" + accountJson
      + ",\"terminal\":" + terminalJson
      + ",\"open_positions\":" + openJson
      + ",\"closed_trades\":" + histJson
      + ",\"bridge_events\":" + eventsJson
      + "}";

   if(InpEnableFileBridge)
   {
      WriteSnapshotFile(payload, false); // MQL4\Files\mt4_bridge\snapshot.json
      WriteSnapshotFile(payload, true);  // MetaQuotes\Terminal\Common\Files\mt4_bridge\snapshot.json
   }

   if(InpEnableHttpPush)
   {
      PushHttpSnapshot(payload);
   }
}
//+------------------------------------------------------------------+
