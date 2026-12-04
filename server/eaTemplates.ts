export function buildUnifiedDopeEaTemplate(
  baseUrl: string,
  fileExt: 'mq5' | 'mq4' = 'mq5'
): string {
  return String.raw`//+------------------------------------------------------------------+
//|                                       DopeForeverScalperEA.${fileExt}   |
//|  DOPE CLOUD TRADING — Unified MT4 & MT5 Institutional Cloud EA   |
//|  Single combined source: compiles cleanly in MetaEditor 5 & 4    |
//|  For MT5: save in MQL5/Experts/DopeForeverScalperEA.mq5          |
//|  For MT4: save/rename in MQL4/Experts/DopeForeverScalperEA.mq4   |
//+------------------------------------------------------------------+
#property copyright "DOPE CLOUD TRADING"
#property link      "${baseUrl}"
#property version   "2.20"
#property strict

#ifdef __MQL5__
   #include <Trade/Trade.mqh>
   CTrade g_trade;
#endif

//--- Cloud Bridge Settings
input string InpApiBaseUrl              = "${baseUrl}/api/ea";
input string InpTerminalToken           = "PASTE_ONE_TIME_TERMINAL_TOKEN_HERE";
input int    InpHeartbeatSec            = 10;
input int    InpMagicNumber             = 880877;
input int    InpSlippagePoints          = 25;

//--- DOPE Institutional Strategy & Risk Fallbacks (auto-synced from Cloud)
input string InpDefaultStrategyMode     = "hybrid";     // scalping | trend | hybrid
input bool   InpDefaultAutoLot          = true;
input double InpDefaultRiskPercent      = 1.5;
input double InpDefaultFixedLot         = 0.05;
input int    InpDefaultMaxPositions     = 3;
input int    InpDefaultStopLossPips     = 25;
input int    InpDefaultTakeProfitPips   = 45;
input double InpDefaultDailyLossPct     = 4.0;
input double InpDailyProfitTargetPct    = 8.0;          // Pause new entries after +8% daily gain (0 = off)
input string InpDefaultInstruments      = "EURUSD,GBPUSD,XAUUSD,USDJPY";

//--- Institutional Execution, Filters & Trade Protection
input double InpDefaultMaxSpreadPips    = 3.5;          // Max allowed spread in pips
input bool   InpDefaultSessionFilter    = true;         // Trade active London/NY liquidity window
input int    InpDefaultStartHourUtc     = 7;            // Session start UTC (0-23)
input int    InpDefaultEndHourUtc       = 20;           // Session end UTC (0-23)
input int    InpFridayStopHourUtc       = 19;           // Avoid Friday rollover entries (24 = off)
input int    InpCooldownMinutes         = 15;           // Minimum cooldown between entries per symbol
input double InpMinAdxStrength          = 18.0;         // Minimum ADX(14) trend strength
input bool   InpDefaultBreakeven        = true;         // Auto move SL to profit lock
input bool   InpEnablePartialTakeProfit = true;         // Scale out 50% at +1.0R and let runner trail
input double InpBreakevenTriggerRatio   = 0.75;         // Move to BE when profit >= 0.75 * SL distance
input double InpBreakevenLockPips       = 2.0;          // Pips locked above/below entry on BE
input bool   InpDefaultTrailingStop     = true;         // Dynamic trailing stop in profit
input double InpTrailingStartPips       = 18.0;         // Start trailing after +pips
input double InpTrailingDistancePips    = 12.0;         // Trailing SL distance in pips
input double InpTrailingStepPips        = 3.0;          // Minimum SL step update in pips
input bool   InpOneTradePerSymbol       = true;         // Max 1 concurrent trade per symbol
input bool   InpShowChartHud            = true;         // Display live EA telemetry HUD on chart

#define MAX_MANAGED_SYMBOLS 12

struct SymbolContext
{
   string   rawName;
   string   brokerSymbol;
   datetime lastBarTime;
   datetime lastTradeTime;
#ifdef __MQL5__
   int      hM5EmaFast;
   int      hM5EmaSlow;
   int      hM15EmaFast;
   int      hM15EmaSlow;
   int      hH1EmaFast;
   int      hH1EmaSlow;
   int      hM5Rsi;
   int      hM15Macd;
   int      hM15Adx;
   int      hM5Atr;
#endif
};

SymbolContext g_symbols[MAX_MANAGED_SYMBOLS];
int           g_symbolCount       = 0;
long          g_scaledTickets[];

//--- Cloud-Synced Runtime State
bool   g_remoteRunning        = false;
bool   g_cloudSyncedOnce      = false;
string g_strategyMode         = "hybrid";
bool   g_useAutoLot           = true;
double g_riskPercent          = 1.5;
double g_fixedLotSize         = 0.05;
int    g_maxPositions         = 3;
int    g_stopLossPips         = 25;
int    g_takeProfitPips       = 45;
double g_dailyLossLimitPct    = 4.0;
double g_maxSpreadPips        = 3.5;
bool   g_useSessionFilter     = true;
int    g_sessionStartHourUtc  = 7;
int    g_sessionEndHourUtc    = 20;
bool   g_enableBreakeven      = true;
bool   g_enableTrailingStop   = true;
string g_symbolFormat         = "standard";
string g_symbolAffix          = "";
string g_instrumentListCsv    = "";

//--- Day Equity Guard State
double   g_dayStartEquity       = 0.0;
int      g_lastEquityDay        = -1;
bool     g_dailyGuardTripped    = false;
bool     g_dailyTargetReached   = false;
datetime g_lastHeartbeatTime    = 0;
string   g_lastCloudNote        = "Awaiting initial Cloud Sync";

string DopePlatformCode()
{
#ifdef __MQL5__
   return "MT5";
#else
   return "MT4";
#endif
}

bool IsTicketAlreadyScaled(const long ticket)
{
   int sz = ArraySize(g_scaledTickets);
   for(int i = 0; i < sz; i++)
      if(g_scaledTickets[i] == ticket) return true;
   return false;
}

void MarkTicketScaled(const long ticket)
{
   if(IsTicketAlreadyScaled(ticket)) return;
   int sz = ArraySize(g_scaledTickets);
   if(sz >= 200)
   {
      for(int i = 0; i < 100; i++)
         g_scaledTickets[i] = g_scaledTickets[i + 100];
      ArrayResize(g_scaledTickets, 100);
      sz = 100;
   }
   ArrayResize(g_scaledTickets, sz + 1);
   g_scaledTickets[sz] = ticket;
}

//+------------------------------------------------------------------+
//| Helper: Clean JSON Extraction (MT4 + MT5 dependency-free)        |
//+------------------------------------------------------------------+
string JsonEscape(const string text)
{
   string out = text;
   StringReplace(out, "\\", "\\\\");
   StringReplace(out, "\"", "\\\"");
   StringReplace(out, "\r", "");
   StringReplace(out, "\n", " ");
   return out;
}

string JsonExtractRawValue(const string json, const string key, const int startPos = 0)
{
   string needle = "\"" + key + "\":";
   int idx = StringFind(json, needle, startPos);
   if(idx < 0) return "";
   int valStart = idx + StringLen(needle);
   int len = StringLen(json);
   while(valStart < len && (StringGetCharacter(json, valStart) == ' ' || StringGetCharacter(json, valStart) == '\t'))
      valStart++;
   if(valStart >= len) return "";

   int first = (int)StringGetCharacter(json, valStart);
   if(first == '"')
   {
      int p = valStart + 1;
      while(p < len)
      {
         int c = (int)StringGetCharacter(json, p);
         if(c == '"' && StringGetCharacter(json, p - 1) != '\\')
            return StringSubstr(json, valStart + 1, p - valStart - 1);
         p++;
      }
      return "";
   }
   if(first == '[' || first == '{')
   {
      int openC  = first;
      int closeC = (first == '[') ? ']' : '}';
      int depth  = 0;
      bool inStr = false;
      int p = valStart;
      while(p < len)
      {
         int c = (int)StringGetCharacter(json, p);
         if(c == '"' && (p == 0 || StringGetCharacter(json, p - 1) != '\\'))
            inStr = !inStr;
         else if(!inStr)
         {
            if(c == openC) depth++;
            else if(c == closeC)
            {
               depth--;
               if(depth == 0)
                  return StringSubstr(json, valStart, p - valStart + 1);
            }
         }
         p++;
      }
      return "";
   }
   int p = valStart;
   while(p < len)
   {
      int c = (int)StringGetCharacter(json, p);
      if(c == ',' || c == '}' || c == ']' || c == ' ' || c == '\r' || c == '\n')
         break;
      p++;
   }
   return StringSubstr(json, valStart, p - valStart);
}

string JsonGetString(const string json, const string key, const string fallback)
{
   string val = JsonExtractRawValue(json, key);
   return (val == "" || val == "null") ? fallback : val;
}

bool JsonGetBool(const string json, const string key, const bool fallback)
{
   string val = JsonExtractRawValue(json, key);
   if(val == "true") return true;
   if(val == "false") return false;
   return fallback;
}

double JsonGetDouble(const string json, const string key, const double fallback)
{
   string val = JsonExtractRawValue(json, key);
   if(val == "" || val == "null") return fallback;
   return StringToDouble(val);
}

int JsonGetInt(const string json, const string key, const int fallback)
{
   string val = JsonExtractRawValue(json, key);
   if(val == "" || val == "null") return fallback;
   return (int)StringToInteger(val);
}

//+------------------------------------------------------------------+
//| Cross-Platform Market, Pip & Symbol Helpers                      |
//+------------------------------------------------------------------+
double GetPipSize(const string sym)
{
   double pt = SymbolInfoDouble(sym, SYMBOL_POINT);
   int digits = (int)SymbolInfoInteger(sym, SYMBOL_DIGITS);
   string upper = sym;
   StringToUpper(upper);
   if(StringFind(upper, "XAU") >= 0 || StringFind(upper, "GOLD") >= 0)
      return (digits >= 2) ? 0.10 : pt * 10.0;
   if(StringFind(upper, "XAG") >= 0 || StringFind(upper, "SILVER") >= 0)
      return (digits >= 3) ? 0.01 : pt * 10.0;
   if(digits == 3 || digits == 5)
      return pt * 10.0;
   return pt;
}

bool DopeEnsureSymbolReady(const string sym)
{
   if(!SymbolSelect(sym, true)) return false;
#ifdef __MQL5__
   return (SymbolInfoDouble(sym, SYMBOL_BID) > 0.0 || SymbolInfoInteger(sym, SYMBOL_DIGITS) > 0);
#else
   return (MarketInfo(sym, MODE_BID) > 0.0);
#endif
}

bool DopeGetQuotes(const string sym, double &askOut, double &bidOut)
{
#ifdef __MQL5__
   MqlTick tick;
   if(!SymbolInfoTick(sym, tick) || tick.ask <= 0.0 || tick.bid <= 0.0) return false;
   askOut = tick.ask;
   bidOut = tick.bid;
   return true;
#else
   RefreshRates();
   askOut = MarketInfo(sym, MODE_ASK);
   bidOut = MarketInfo(sym, MODE_BID);
   return (askOut > 0.0 && bidOut > 0.0);
#endif
}

string ResolveBrokerSymbol(const string rawBase)
{
   string clean = rawBase;
   StringTrimLeft(clean);
   StringTrimRight(clean);
   StringToUpper(clean);
   if(clean == "") return "";

   if(g_symbolAffix != "")
   {
      string candidate = clean;
      if(g_symbolFormat == "suffix") candidate = clean + g_symbolAffix;
      else if(g_symbolFormat == "prefix") candidate = g_symbolAffix + clean;
      if(DopeEnsureSymbolReady(candidate)) return candidate;
   }

   if(DopeEnsureSymbolReady(clean)) return clean;

   int total = SymbolsTotal(false);
   for(int i = 0; i < total; i++)
   {
      string name = SymbolName(i, false);
      string upper = name;
      StringToUpper(upper);
      if(StringFind(upper, clean) >= 0 && StringLen(upper) <= StringLen(clean) + 6)
      {
         if(DopeEnsureSymbolReady(name))
            return name;
      }
   }
   return "";
}

#ifdef __MQL5__
ENUM_ORDER_TYPE_FILLING ResolveFillingMode(const string sym)
{
   long filling = SymbolInfoInteger(sym, SYMBOL_FILLING_MODE);
   if((filling & SYMBOL_FILLING_IOC) == SYMBOL_FILLING_IOC) return ORDER_FILLING_IOC;
   if((filling & SYMBOL_FILLING_FOK) == SYMBOL_FILLING_FOK) return ORDER_FILLING_FOK;
   return ORDER_FILLING_RETURN;
}
#endif

void ReleaseAllHandles()
{
#ifdef __MQL5__
   for(int i = 0; i < g_symbolCount; i++)
   {
      if(g_symbols[i].hM5EmaFast  != INVALID_HANDLE) IndicatorRelease(g_symbols[i].hM5EmaFast);
      if(g_symbols[i].hM5EmaSlow  != INVALID_HANDLE) IndicatorRelease(g_symbols[i].hM5EmaSlow);
      if(g_symbols[i].hM15EmaFast != INVALID_HANDLE) IndicatorRelease(g_symbols[i].hM15EmaFast);
      if(g_symbols[i].hM15EmaSlow != INVALID_HANDLE) IndicatorRelease(g_symbols[i].hM15EmaSlow);
      if(g_symbols[i].hH1EmaFast  != INVALID_HANDLE) IndicatorRelease(g_symbols[i].hH1EmaFast);
      if(g_symbols[i].hH1EmaSlow  != INVALID_HANDLE) IndicatorRelease(g_symbols[i].hH1EmaSlow);
      if(g_symbols[i].hM5Rsi      != INVALID_HANDLE) IndicatorRelease(g_symbols[i].hM5Rsi);
      if(g_symbols[i].hM15Macd    != INVALID_HANDLE) IndicatorRelease(g_symbols[i].hM15Macd);
      if(g_symbols[i].hM15Adx     != INVALID_HANDLE) IndicatorRelease(g_symbols[i].hM15Adx);
      if(g_symbols[i].hM5Atr      != INVALID_HANDLE) IndicatorRelease(g_symbols[i].hM5Atr);
   }
#endif
   g_symbolCount = 0;
}

void RegisterSymbolSlot(const string rawName, const string brokerSym)
{
   if(g_symbolCount >= MAX_MANAGED_SYMBOLS) return;
   int idx = g_symbolCount;
   g_symbols[idx].rawName       = rawName;
   g_symbols[idx].brokerSymbol  = brokerSym;
   g_symbols[idx].lastBarTime   = 0;
   g_symbols[idx].lastTradeTime = 0;
#ifdef __MQL5__
   g_symbols[idx].hM5EmaFast    = iMA(brokerSym, PERIOD_M5, 9, 0, MODE_EMA, PRICE_CLOSE);
   g_symbols[idx].hM5EmaSlow    = iMA(brokerSym, PERIOD_M5, 21, 0, MODE_EMA, PRICE_CLOSE);
   g_symbols[idx].hM15EmaFast   = iMA(brokerSym, PERIOD_M15, 21, 0, MODE_EMA, PRICE_CLOSE);
   g_symbols[idx].hM15EmaSlow   = iMA(brokerSym, PERIOD_M15, 50, 0, MODE_EMA, PRICE_CLOSE);
   g_symbols[idx].hH1EmaFast    = iMA(brokerSym, PERIOD_H1, 50, 0, MODE_EMA, PRICE_CLOSE);
   g_symbols[idx].hH1EmaSlow    = iMA(brokerSym, PERIOD_H1, 200, 0, MODE_EMA, PRICE_CLOSE);
   g_symbols[idx].hM5Rsi        = iRSI(brokerSym, PERIOD_M5, 14, PRICE_CLOSE);
   g_symbols[idx].hM15Macd      = iMACD(brokerSym, PERIOD_M15, 12, 26, 9, PRICE_CLOSE);
   g_symbols[idx].hM15Adx       = iADX(brokerSym, PERIOD_M15, 14);
   g_symbols[idx].hM5Atr        = iATR(brokerSym, PERIOD_M5, 14);
#endif
   iBars(brokerSym, PERIOD_M5);
   iBars(brokerSym, PERIOD_M15);
   iBars(brokerSym, PERIOD_H1);
   g_symbolCount++;
   Print("[DOPE EA ", DopePlatformCode(), "] Registered symbol: ", brokerSym);
}

void RebuildSymbolContexts(const string csvSymbols)
{
   ReleaseAllHandles();
   string parts[];
   int count = StringSplit(csvSymbols, ',', parts);
   for(int i = 0; i < count && g_symbolCount < MAX_MANAGED_SYMBOLS; i++)
   {
      string raw = parts[i];
      StringTrimLeft(raw);
      StringTrimRight(raw);
      if(raw == "") continue;

      string brokerSym = ResolveBrokerSymbol(raw);
      if(brokerSym == "")
      {
         Print("[DOPE EA] Broker symbol not found for ", raw, " — skipping.");
         continue;
      }

      bool dup = false;
      for(int k = 0; k < g_symbolCount; k++)
      {
         if(g_symbols[k].brokerSymbol == brokerSym) { dup = true; break; }
      }
      if(!dup) RegisterSymbolSlot(raw, brokerSym);
   }

   if(g_symbolCount == 0 && DopeEnsureSymbolReady(Symbol()))
      RegisterSymbolSlot(Symbol(), Symbol());
}

//+------------------------------------------------------------------+
//| Position Counting, Equity Guards & Spread/Session Filters        |
//+------------------------------------------------------------------+
int CountOpenEaPositions(const string symFilter = "")
{
   int count = 0;
#ifdef __MQL5__
   for(int i = PositionsTotal() - 1; i >= 0; i--)
   {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0) continue;
      if((int)PositionGetInteger(POSITION_MAGIC) != InpMagicNumber) continue;
      if(symFilter == "" || PositionGetString(POSITION_SYMBOL) == symFilter)
         count++;
   }
#else
   for(int i = OrdersTotal() - 1; i >= 0; i--)
   {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES)) continue;
      if(OrderMagicNumber() != InpMagicNumber) continue;
      if(OrderType() != OP_BUY && OrderType() != OP_SELL) continue;
      if(symFilter == "" || OrderSymbol() == symFilter)
         count++;
   }
#endif
   return count;
}

void UpdateDailyEquityBaseline()
{
   MqlDateTime dt;
   TimeToStruct(TimeCurrent(), dt);
   if(dt.day_of_year != g_lastEquityDay || g_dayStartEquity <= 0.0)
   {
      g_lastEquityDay      = dt.day_of_year;
      g_dayStartEquity     = AccountInfoDouble(ACCOUNT_EQUITY);
      g_dailyGuardTripped  = false;
      g_dailyTargetReached = false;
   }
   double equity = AccountInfoDouble(ACCOUNT_EQUITY);
   if(g_dayStartEquity > 0.0)
   {
      double ddPct = ((g_dayStartEquity - equity) / g_dayStartEquity) * 100.0;
      if(ddPct >= g_dailyLossLimitPct)
         g_dailyGuardTripped = true;

      if(InpDailyProfitTargetPct > 0.0)
      {
         double gainPct = ((equity - g_dayStartEquity) / g_dayStartEquity) * 100.0;
         if(gainPct >= InpDailyProfitTargetPct)
            g_dailyTargetReached = true;
      }
   }
}

bool IsTradingWindowOpen()
{
   MqlDateTime gmt;
   TimeToStruct(TimeGMT(), gmt);
   if(gmt.day_of_week == 0 || gmt.day_of_week == 6) return false;
   if(gmt.day_of_week == 5 && InpFridayStopHourUtc < 24 && gmt.hour >= InpFridayStopHourUtc)
      return false;
   if(!g_useSessionFilter) return true;

   if(g_sessionStartHourUtc <= g_sessionEndHourUtc)
      return (gmt.hour >= g_sessionStartHourUtc && gmt.hour < g_sessionEndHourUtc);
   return (gmt.hour >= g_sessionStartHourUtc || gmt.hour < g_sessionEndHourUtc);
}

bool IsSpreadAcceptable(const string sym)
{
   double ask = 0.0, bid = 0.0;
   if(!DopeGetQuotes(sym, ask, bid)) return false;
   double pip = GetPipSize(sym);
   if(pip <= 0.0) return false;
   double spreadPips = (ask - bid) / pip;
   double maxAllowed = g_maxSpreadPips;
   string upper = sym;
   StringToUpper(upper);
   if(StringFind(upper, "XAU") >= 0 || StringFind(upper, "GOLD") >= 0)
      maxAllowed = MathMax(g_maxSpreadPips, 5.5);
   return (spreadPips <= maxAllowed);
}

double CalculateOrderVolume(const string sym, const double slDistancePrice, const int signal, const double entryPrice)
{
   double minVol  = SymbolInfoDouble(sym, SYMBOL_VOLUME_MIN);
   double maxVol  = SymbolInfoDouble(sym, SYMBOL_VOLUME_MAX);
   double stepVol = SymbolInfoDouble(sym, SYMBOL_VOLUME_STEP);
   if(stepVol <= 0.0) stepVol = 0.01;
   if(minVol <= 0.0) minVol = 0.01;
   if(maxVol <= 0.0) maxVol = 100.0;

   double rawLots = g_fixedLotSize;
   if(g_useAutoLot && slDistancePrice > 0.0)
   {
      double equity    = AccountInfoDouble(ACCOUNT_EQUITY);
      double riskMoney = equity * (g_riskPercent / 100.0);
#ifdef __MQL5__
      double tickVal   = SymbolInfoDouble(sym, SYMBOL_TRADE_TICK_VALUE_LOSS);
      if(tickVal <= 0.0) tickVal = SymbolInfoDouble(sym, SYMBOL_TRADE_TICK_VALUE);
#else
      double tickVal   = SymbolInfoDouble(sym, SYMBOL_TRADE_TICK_VALUE);
#endif
      double tickSize  = SymbolInfoDouble(sym, SYMBOL_TRADE_TICK_SIZE);
      if(tickVal > 0.0 && tickSize > 0.0)
      {
         double slTicks    = slDistancePrice / tickSize;
         double lossPerLot = slTicks * tickVal;
         if(lossPerLot > 0.0)
            rawLots = riskMoney / lossPerLot;
      }
   }

   double normalized = MathFloor(rawLots / stepVol) * stepVol;
   normalized = MathMax(minVol, MathMin(maxVol, normalized));

#ifdef __MQL5__
   ENUM_ORDER_TYPE oType = (signal == 1) ? ORDER_TYPE_BUY : ORDER_TYPE_SELL;
   double requiredMargin = 0.0;
   double freeMargin = AccountInfoDouble(ACCOUNT_MARGIN_FREE);
   if(OrderCalcMargin(oType, sym, normalized, entryPrice, requiredMargin))
   {
      if(requiredMargin > freeMargin * 0.85 && requiredMargin > 0.0)
      {
         double scaled = MathFloor((normalized * (freeMargin * 0.70 / requiredMargin)) / stepVol) * stepVol;
         normalized = MathMax(minVol, scaled);
      }
   }
#else
   int oCmd = (signal == 1) ? OP_BUY : OP_SELL;
   double remMargin = AccountFreeMarginCheck(sym, oCmd, normalized);
   if(remMargin <= 0.0)
      normalized = minVol;
#endif
   return NormalizeDouble(normalized, 2);
}

//+------------------------------------------------------------------+
//| Unified DOPE Institutional Confluence Strategy (MT4 + MT5)       |
//| Returns: +1 = BUY, -1 = SELL, 0 = NO SIGNAL                      |
//+------------------------------------------------------------------+
bool LoadIndicatorSnapshot(
   SymbolContext &ctx,
   double &m5Fast1, double &m5Fast2,
   double &m5Slow1, double &m5Slow2,
   double &m15Fast1, double &m15Slow1,
   double &h1Fast1, double &h1Slow1,
   double &m5Rsi1,
   double &macd1, double &macd2, double &macdSig1,
   double &m15Adx1,
   double &m5Atr1
)
{
   string sym = ctx.brokerSymbol;
#ifdef __MQL5__
   if(BarsCalculated(ctx.hM5EmaFast)  < 30 || BarsCalculated(ctx.hM5EmaSlow)  < 30 ||
      BarsCalculated(ctx.hM15EmaFast) < 30 || BarsCalculated(ctx.hM15EmaSlow) < 60 ||
      BarsCalculated(ctx.hH1EmaFast)  < 60 || BarsCalculated(ctx.hH1EmaSlow)  < 210 ||
      BarsCalculated(ctx.hM5Rsi)      < 30 || BarsCalculated(ctx.hM15Macd)    < 40 ||
      BarsCalculated(ctx.hM15Adx)     < 30 || BarsCalculated(ctx.hM5Atr)      < 30)
      return false;

   double bM5F[2], bM5S[2], bM15F[1], bM15S[1], bH1F[1], bH1S[1];
   double bRsi[1], bMacdM[2], bMacdS[1], bAdx[1], bAtr[1];
   ArraySetAsSeries(bM5F, true);   ArraySetAsSeries(bM5S, true);
   ArraySetAsSeries(bMacdM, true);

   if(CopyBuffer(ctx.hM5EmaFast,  0, 1, 2, bM5F)   < 2) return false;
   if(CopyBuffer(ctx.hM5EmaSlow,  0, 1, 2, bM5S)   < 2) return false;
   if(CopyBuffer(ctx.hM15EmaFast, 0, 1, 1, bM15F)  < 1) return false;
   if(CopyBuffer(ctx.hM15EmaSlow, 0, 1, 1, bM15S)  < 1) return false;
   if(CopyBuffer(ctx.hH1EmaFast,  0, 1, 1, bH1F)   < 1) return false;
   if(CopyBuffer(ctx.hH1EmaSlow,  0, 1, 1, bH1S)   < 1) return false;
   if(CopyBuffer(ctx.hM5Rsi,      0, 1, 1, bRsi)   < 1) return false;
   if(CopyBuffer(ctx.hM15Macd,    0, 1, 2, bMacdM) < 2) return false;
   if(CopyBuffer(ctx.hM15Macd,    1, 1, 1, bMacdS) < 1) return false;
   if(CopyBuffer(ctx.hM15Adx,     0, 1, 1, bAdx)   < 1) return false;
   if(CopyBuffer(ctx.hM5Atr,      0, 1, 1, bAtr)   < 1) return false;

   m5Fast1  = bM5F[0];   m5Fast2  = bM5F[1];
   m5Slow1  = bM5S[0];   m5Slow2  = bM5S[1];
   m15Fast1 = bM15F[0];  m15Slow1 = bM15S[0];
   h1Fast1  = bH1F[0];   h1Slow1  = bH1S[0];
   m5Rsi1   = bRsi[0];
   macd1    = bMacdM[0]; macd2    = bMacdM[1];
   macdSig1 = bMacdS[0];
   m15Adx1  = bAdx[0];
   m5Atr1   = bAtr[0];
   return true;
#else
   if(iBars(sym, PERIOD_H1) < 210 || iBars(sym, PERIOD_M15) < 60 || iBars(sym, PERIOD_M5) < 30)
      return false;

   m5Fast1  = iMA(sym, PERIOD_M5,  9,  0, MODE_EMA, PRICE_CLOSE, 1);
   m5Fast2  = iMA(sym, PERIOD_M5,  9,  0, MODE_EMA, PRICE_CLOSE, 2);
   m5Slow1  = iMA(sym, PERIOD_M5,  21, 0, MODE_EMA, PRICE_CLOSE, 1);
   m5Slow2  = iMA(sym, PERIOD_M5,  21, 0, MODE_EMA, PRICE_CLOSE, 2);
   m15Fast1 = iMA(sym, PERIOD_M15, 21, 0, MODE_EMA, PRICE_CLOSE, 1);
   m15Slow1 = iMA(sym, PERIOD_M15, 50, 0, MODE_EMA, PRICE_CLOSE, 1);
   h1Fast1  = iMA(sym, PERIOD_H1,  50, 0, MODE_EMA, PRICE_CLOSE, 1);
   h1Slow1  = iMA(sym, PERIOD_H1,  200,0, MODE_EMA, PRICE_CLOSE, 1);
   m5Rsi1   = iRSI(sym, PERIOD_M5, 14, PRICE_CLOSE, 1);
   macd1    = iMACD(sym, PERIOD_M15, 12, 26, 9, PRICE_CLOSE, MODE_MAIN, 1);
   macd2    = iMACD(sym, PERIOD_M15, 12, 26, 9, PRICE_CLOSE, MODE_MAIN, 2);
   macdSig1 = iMACD(sym, PERIOD_M15, 12, 26, 9, PRICE_CLOSE, MODE_SIGNAL, 1);
   m15Adx1  = iADX(sym, PERIOD_M15, 14, PRICE_CLOSE, MODE_MAIN, 1);
   m5Atr1   = iATR(sym, PERIOD_M5, 14, 1);
   return (h1Slow1 > 0.0 && m5Atr1 > 0.0);
#endif
}

int EvaluateSignal(SymbolContext &ctx)
{
   string sym = ctx.brokerSymbol;
   double pip = GetPipSize(sym);
   if(pip <= 0.0) return 0;

   double m5Fast1 = 0, m5Fast2 = 0, m5Slow1 = 0, m5Slow2 = 0;
   double m15Fast1 = 0, m15Slow1 = 0, h1Fast1 = 0, h1Slow1 = 0;
   double m5Rsi1 = 0, macd1 = 0, macd2 = 0, macdSig1 = 0, m15Adx1 = 0, m5Atr1 = 0;

   if(!LoadIndicatorSnapshot(
      ctx,
      m5Fast1, m5Fast2, m5Slow1, m5Slow2,
      m15Fast1, m15Slow1, h1Fast1, h1Slow1,
      m5Rsi1, macd1, macd2, macdSig1, m15Adx1, m5Atr1
   ))
      return 0;

   // Minimum volatility check (avoid dead low-liquidity chop)
   if(m5Atr1 < (1.2 * pip)) return 0;

   // Trend strength filter via ADX(14)
   double minAdx = (g_strategyMode == "trend") ? MathMax(InpMinAdxStrength, 22.0) : InpMinAdxStrength;
   if(m15Adx1 < minAdx) return 0;

   double m5Close1  = iClose(sym, PERIOD_M5, 1);
   double m5Open1   = iOpen(sym, PERIOD_M5, 1);
   double m5Low1    = iLow(sym, PERIOD_M5, 1);
   double m5High1   = iHigh(sym, PERIOD_M5, 1);
   double m15Close1 = iClose(sym, PERIOD_M15, 1);
   double h1Close1  = iClose(sym, PERIOD_H1, 1);

   bool h1BullBias = (h1Fast1 > h1Slow1) && (h1Close1 > h1Fast1);
   bool h1BearBias = (h1Fast1 < h1Slow1) && (h1Close1 < h1Fast1);

   bool m5CrossUp   = (m5Fast1 > m5Slow1) && (m5Fast2 <= m5Slow2);
   bool m5CrossDown = (m5Fast1 < m5Slow1) && (m5Fast2 >= m5Slow2);

   bool m5PullbackBuy  = (m5Fast1 > m5Slow1) && (m5Low1 <= m5Slow1) && (m5Close1 > m5Fast1) && (m5Close1 > m5Open1);
   bool m5PullbackSell = (m5Fast1 < m5Slow1) && (m5High1 >= m5Slow1) && (m5Close1 < m5Fast1) && (m5Close1 < m5Open1);

   bool rsiHealthyBuy  = (m5Rsi1 >= 48.0 && m5Rsi1 <= 68.0);
   bool rsiHealthySell = (m5Rsi1 >= 32.0 && m5Rsi1 <= 52.0);

   bool macdBull = (macd1 > macdSig1) && (macd1 >= macd2);
   bool macdBear = (macd1 < macdSig1) && (macd1 <= macd2);

   if(g_strategyMode == "scalping")
   {
      if((h1Fast1 > h1Slow1) && (m5CrossUp || m5PullbackBuy) && rsiHealthyBuy && m5Close1 > m5Open1)
         return 1;
      if((h1Fast1 < h1Slow1) && (m5CrossDown || m5PullbackSell) && rsiHealthySell && m5Close1 < m5Open1)
         return -1;
      return 0;
   }

   if(g_strategyMode == "trend")
   {
      if(h1BullBias && m15Fast1 > m15Slow1 && macdBull && m15Close1 > m15Fast1 && m5Rsi1 < 70.0)
         return 1;
      if(h1BearBias && m15Fast1 < m15Slow1 && macdBear && m15Close1 < m15Fast1 && m5Rsi1 > 30.0)
         return -1;
      return 0;
   }

   // Hybrid Institutional Confluence (H1 Macro + M15 MACD/Trend + M5 Pullback Trigger)
   if(h1BullBias && m15Fast1 > m15Slow1 && macdBull && (m5CrossUp || m5PullbackBuy) && rsiHealthyBuy)
      return 1;
   if(h1BearBias && m15Fast1 < m15Slow1 && macdBear && (m5CrossDown || m5PullbackSell) && rsiHealthySell)
      return -1;

   return 0;
}

//+------------------------------------------------------------------+
//| Cross-Platform Trade Execution, Partial Scale-Out & Protection   |
//+------------------------------------------------------------------+
bool OpenManagedTrade(const string sym, const int signal)
{
   if(!IsSpreadAcceptable(sym))
   {
      Print("[DOPE EA] Spread guard skipped ", sym);
      return false;
   }

   double ask = 0.0, bid = 0.0;
   if(!DopeGetQuotes(sym, ask, bid)) return false;

   int    digits      = (int)SymbolInfoInteger(sym, SYMBOL_DIGITS);
   double pip         = GetPipSize(sym);
   double pt          = SymbolInfoDouble(sym, SYMBOL_POINT);
   double minStopDist = (double)SymbolInfoInteger(sym, SYMBOL_TRADE_STOPS_LEVEL) * pt;

   double slDist = MathMax(g_stopLossPips * pip, minStopDist + 5.0 * pt);
   double tpDist = MathMax(g_takeProfitPips * pip, minStopDist + 5.0 * pt);
   double entry  = (signal == 1) ? ask : bid;
   double sl     = (signal == 1) ? NormalizeDouble(entry - slDist, digits) : NormalizeDouble(entry + slDist, digits);
   double tp     = (signal == 1) ? NormalizeDouble(entry + tpDist, digits) : NormalizeDouble(entry - tpDist, digits);
   double lots   = CalculateOrderVolume(sym, slDist, signal, entry);
   string comment = "DOPE_" + g_strategyMode;

#ifdef __MQL5__
   g_trade.SetExpertMagicNumber(InpMagicNumber);
   g_trade.SetDeviationInPoints(InpSlippagePoints);
   g_trade.SetTypeFilling(ResolveFillingMode(sym));
   if(signal == 1)
   {
      if(g_trade.Buy(lots, sym, ask, sl, tp, comment))
      {
         Print("[DOPE EA MT5] BUY opened ", sym, " lots=", lots, " SL=", sl, " TP=", tp);
         return true;
      }
      Print("[DOPE EA MT5] BUY failed ", sym, " err=", g_trade.ResultRetcodeDescription());
      return false;
   }
   else if(signal == -1)
   {
      if(g_trade.Sell(lots, sym, bid, sl, tp, comment))
      {
         Print("[DOPE EA MT5] SELL opened ", sym, " lots=", lots, " SL=", sl, " TP=", tp);
         return true;
      }
      Print("[DOPE EA MT5] SELL failed ", sym, " err=", g_trade.ResultRetcodeDescription());
      return false;
   }
   return false;
#else
   int cmd = (signal == 1) ? OP_BUY : OP_SELL;
   color clr = (signal == 1) ? clrDodgerBlue : clrOrangeRed;
   int tk = OrderSend(sym, cmd, lots, entry, InpSlippagePoints, sl, tp, comment, InpMagicNumber, 0, clr);
   if(tk >= 0)
   {
      Print("[DOPE EA MT4] ", (signal == 1 ? "BUY" : "SELL"), " opened ", sym, " lots=", lots, " SL=", sl, " TP=", tp);
      return true;
   }
   Print("[DOPE EA MT4] OrderSend failed ", sym, " err=", GetLastError());
   return false;
#endif
}

void ManageOpenPositions()
{
   if(!g_enableBreakeven && !g_enableTrailingStop && !InpEnablePartialTakeProfit) return;

#ifdef __MQL5__
   for(int i = PositionsTotal() - 1; i >= 0; i--)
   {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0) continue;
      if((int)PositionGetInteger(POSITION_MAGIC) != InpMagicNumber) continue;

      string sym       = PositionGetString(POSITION_SYMBOL);
      long   posType   = PositionGetInteger(POSITION_TYPE);
      double openPrice = PositionGetDouble(POSITION_PRICE_OPEN);
      double curSl     = PositionGetDouble(POSITION_SL);
      double curTp     = PositionGetDouble(POSITION_TP);
      double curVol    = PositionGetDouble(POSITION_VOLUME);
      double minVol    = SymbolInfoDouble(sym, SYMBOL_VOLUME_MIN);
      double stepVol   = SymbolInfoDouble(sym, SYMBOL_VOLUME_STEP);
      if(stepVol <= 0.0) stepVol = 0.01;

      double ask = 0.0, bid = 0.0;
      if(!DopeGetQuotes(sym, ask, bid)) continue;

      double pip       = GetPipSize(sym);
      double pt        = SymbolInfoDouble(sym, SYMBOL_POINT);
      int    digits    = (int)SymbolInfoInteger(sym, SYMBOL_DIGITS);
      double minStops  = (double)SymbolInfoInteger(sym, SYMBOL_TRADE_STOPS_LEVEL) * pt;
      double curPrice  = (posType == POSITION_TYPE_BUY) ? bid : ask;
      double slDist    = g_stopLossPips * pip;
      double profitDist= (posType == POSITION_TYPE_BUY) ? (curPrice - openPrice) : (openPrice - curPrice);

      if(InpEnablePartialTakeProfit && !IsTicketAlreadyScaled((long)ticket) && profitDist >= slDist)
      {
         double halfVol = MathFloor((curVol * 0.5) / stepVol) * stepVol;
         if(halfVol >= minVol && (curVol - halfVol) >= minVol)
         {
            g_trade.SetExpertMagicNumber(InpMagicNumber);
            g_trade.SetTypeFilling(ResolveFillingMode(sym));
            if(g_trade.PositionClosePartial(ticket, NormalizeDouble(halfVol, 2)))
            {
               MarkTicketScaled((long)ticket);
               Print("[DOPE EA MT5] Partial 50% TP1 closed ticket=", IntegerToString((long)ticket));
            }
         }
         else
         {
            MarkTicketScaled((long)ticket);
         }
      }

      double newSl = curSl;
      if(posType == POSITION_TYPE_BUY)
      {
         if(g_enableBreakeven && profitDist >= (slDist * InpBreakevenTriggerRatio))
         {
            double beSl = NormalizeDouble(openPrice + InpBreakevenLockPips * pip, digits);
            if((curPrice - beSl) > minStops && (curSl == 0.0 || beSl > curSl + pt))
               newSl = beSl;
         }
         if(g_enableTrailingStop && profitDist >= (InpTrailingStartPips * pip))
         {
            double trailSl = NormalizeDouble(curPrice - InpTrailingDistancePips * pip, digits);
            if((curPrice - trailSl) > minStops && trailSl > newSl + (InpTrailingStepPips * pip))
               newSl = trailSl;
         }
         if(newSl > curSl + pt)
            g_trade.PositionModify(ticket, newSl, curTp);
      }
      else if(posType == POSITION_TYPE_SELL)
      {
         if(g_enableBreakeven && profitDist >= (slDist * InpBreakevenTriggerRatio))
         {
            double beSl = NormalizeDouble(openPrice - InpBreakevenLockPips * pip, digits);
            if((beSl - curPrice) > minStops && (curSl == 0.0 || beSl < curSl - pt))
               newSl = beSl;
         }
         if(g_enableTrailingStop && profitDist >= (InpTrailingStartPips * pip))
         {
            double trailSl = NormalizeDouble(curPrice + InpTrailingDistancePips * pip, digits);
            if((trailSl - curPrice) > minStops && (newSl == 0.0 || trailSl < newSl - (InpTrailingStepPips * pip)))
               newSl = trailSl;
         }
         if(newSl > 0.0 && (curSl == 0.0 || newSl < curSl - pt))
            g_trade.PositionModify(ticket, newSl, curTp);
      }
   }
#else
   RefreshRates();
   for(int i = OrdersTotal() - 1; i >= 0; i--)
   {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES)) continue;
      if(OrderMagicNumber() != InpMagicNumber) continue;
      if(OrderType() != OP_BUY && OrderType() != OP_SELL) continue;

      int    tk        = OrderTicket();
      string sym       = OrderSymbol();
      double openPrice = OrderOpenPrice();
      double curSl     = OrderStopLoss();
      double curTp     = OrderTakeProfit();
      double curVol    = OrderLots();
      double minVol    = SymbolInfoDouble(sym, SYMBOL_VOLUME_MIN);
      double stepVol   = SymbolInfoDouble(sym, SYMBOL_VOLUME_STEP);
      if(stepVol <= 0.0) stepVol = 0.01;

      double ask = 0.0, bid = 0.0;
      if(!DopeGetQuotes(sym, ask, bid)) continue;

      double pip       = GetPipSize(sym);
      double pt        = SymbolInfoDouble(sym, SYMBOL_POINT);
      int    digits    = (int)SymbolInfoInteger(sym, SYMBOL_DIGITS);
      double minStops  = (double)SymbolInfoInteger(sym, SYMBOL_TRADE_STOPS_LEVEL) * pt;
      double curPrice  = (OrderType() == OP_BUY) ? bid : ask;
      double slDist    = g_stopLossPips * pip;
      double profitDist= (OrderType() == OP_BUY) ? (curPrice - openPrice) : (openPrice - curPrice);

      if(InpEnablePartialTakeProfit && !IsTicketAlreadyScaled((long)tk) && profitDist >= slDist)
      {
         double halfVol = MathFloor((curVol * 0.5) / stepVol) * stepVol;
         if(halfVol >= minVol && (curVol - halfVol) >= minVol)
         {
            if(OrderClose(tk, NormalizeDouble(halfVol, 2), curPrice, InpSlippagePoints, clrAqua))
            {
               MarkTicketScaled((long)tk);
               continue;
            }
         }
         else
         {
            MarkTicketScaled((long)tk);
         }
      }

      double newSl = curSl;
      if(OrderType() == OP_BUY)
      {
         if(g_enableBreakeven && profitDist >= (slDist * InpBreakevenTriggerRatio))
         {
            double beSl = NormalizeDouble(openPrice + InpBreakevenLockPips * pip, digits);
            if((curPrice - beSl) > minStops && (curSl == 0.0 || beSl > curSl + pt))
               newSl = beSl;
         }
         if(g_enableTrailingStop && profitDist >= (InpTrailingStartPips * pip))
         {
            double trailSl = NormalizeDouble(curPrice - InpTrailingDistancePips * pip, digits);
            if((curPrice - trailSl) > minStops && trailSl > newSl + (InpTrailingStepPips * pip))
               newSl = trailSl;
         }
         if(newSl > curSl + pt)
            OrderModify(tk, openPrice, newSl, curTp, 0, clrAqua);
      }
      else if(OrderType() == OP_SELL)
      {
         if(g_enableBreakeven && profitDist >= (slDist * InpBreakevenTriggerRatio))
         {
            double beSl = NormalizeDouble(openPrice - InpBreakevenLockPips * pip, digits);
            if((beSl - curPrice) > minStops && (curSl == 0.0 || beSl < curSl - pt))
               newSl = beSl;
         }
         if(g_enableTrailingStop && profitDist >= (InpTrailingStartPips * pip))
         {
            double trailSl = NormalizeDouble(curPrice + InpTrailingDistancePips * pip, digits);
            if((trailSl - curPrice) > minStops && (newSl == 0.0 || trailSl < newSl - (InpTrailingStepPips * pip)))
               newSl = trailSl;
         }
         if(newSl > 0.0 && (curSl == 0.0 || newSl < curSl - pt))
            OrderModify(tk, openPrice, newSl, curTp, 0, clrAqua);
      }
   }
#endif
}

void ExecuteCloseAllPositions()
{
#ifdef __MQL5__
   g_trade.SetExpertMagicNumber(InpMagicNumber);
   g_trade.SetDeviationInPoints(InpSlippagePoints);
   for(int i = PositionsTotal() - 1; i >= 0; i--)
   {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0) continue;
      if((int)PositionGetInteger(POSITION_MAGIC) != InpMagicNumber) continue;
      g_trade.PositionClose(ticket);
   }
#else
   RefreshRates();
   for(int i = OrdersTotal() - 1; i >= 0; i--)
   {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES)) continue;
      if(OrderMagicNumber() != InpMagicNumber) continue;
      double ask = 0.0, bid = 0.0;
      if(!DopeGetQuotes(OrderSymbol(), ask, bid)) continue;
      if(OrderType() == OP_BUY)
         OrderClose(OrderTicket(), OrderLots(), bid, InpSlippagePoints, clrWhite);
      else if(OrderType() == OP_SELL)
         OrderClose(OrderTicket(), OrderLots(), ask, InpSlippagePoints, clrWhite);
   }
#endif
}

//+------------------------------------------------------------------+
//| Cloud API Communication (Heartbeat, Config Sync, Command Ack)    |
//+------------------------------------------------------------------+
void AcknowledgeCommand(const string commandId, const string note)
{
   if(commandId == "") return;
   string headers = "Content-Type: application/json\r\nX-Dope-EA-Key: " + InpTerminalToken + "\r\n";
   string payload = "{\"commandId\":\"" + JsonEscape(commandId) + "\",\"note\":\"" + JsonEscape(note) + "\"}";
   char postData[], result[];
   string resHeaders;
   StringToCharArray(payload, postData, 0, StringLen(payload));
   WebRequest("POST", InpApiBaseUrl + "/command-ack", headers, 5000, postData, result, resHeaders);
}

void ParseSyncResponse(const string resp)
{
   g_cloudSyncedOnce = true;
   g_remoteRunning   = JsonGetBool(resp, "desiredRunning", g_remoteRunning);

   string cfgJson = JsonExtractRawValue(resp, "strategyConfig");
   if(cfgJson != "")
   {
      string mode = JsonGetString(cfgJson, "strategyMode", g_strategyMode);
      if(mode == "scalping" || mode == "trend" || mode == "hybrid")
         g_strategyMode = mode;

      g_riskPercent         = MathMax(0.1, MathMin(10.0, JsonGetDouble(cfgJson, "riskPercent", g_riskPercent)));
      g_fixedLotSize        = MathMax(0.01, MathMin(50.0, JsonGetDouble(cfgJson, "fixedLotSize", g_fixedLotSize)));
      g_useAutoLot          = JsonGetBool(cfgJson, "useAutoLot", g_useAutoLot);
      g_maxPositions        = MathMax(1, MathMin(20, JsonGetInt(cfgJson, "maxPositions", g_maxPositions)));
      g_stopLossPips        = MathMax(5, MathMin(500, JsonGetInt(cfgJson, "stopLossPips", g_stopLossPips)));
      g_takeProfitPips      = MathMax(5, MathMin(1000, JsonGetInt(cfgJson, "takeProfitPips", g_takeProfitPips)));
      g_dailyLossLimitPct   = MathMax(0.5, MathMin(25.0, JsonGetDouble(cfgJson, "dailyLossLimitPercent", g_dailyLossLimitPct)));
      g_enableBreakeven     = JsonGetBool(cfgJson, "enableBreakeven", g_enableBreakeven);
      g_enableTrailingStop  = JsonGetBool(cfgJson, "enableTrailingStop", g_enableTrailingStop);
      g_maxSpreadPips       = MathMax(0.5, MathMin(25.0, JsonGetDouble(cfgJson, "maxSpreadPips", g_maxSpreadPips)));
      g_useSessionFilter    = JsonGetBool(cfgJson, "useSessionFilter", g_useSessionFilter);
      g_sessionStartHourUtc = MathMax(0, MathMin(23, JsonGetInt(cfgJson, "sessionStartHourUtc", g_sessionStartHourUtc)));
      g_sessionEndHourUtc   = MathMax(0, MathMin(23, JsonGetInt(cfgJson, "sessionEndHourUtc", g_sessionEndHourUtc)));
      g_symbolFormat        = JsonGetString(cfgJson, "symbolFormat", g_symbolFormat);
      g_symbolAffix         = JsonGetString(cfgJson, "symbolAffix", g_symbolAffix);

      string arrRaw = JsonExtractRawValue(cfgJson, "instruments");
      if(StringLen(arrRaw) >= 2)
      {
         string cleaned = arrRaw;
         StringReplace(cleaned, "[", "");
         StringReplace(cleaned, "]", "");
         StringReplace(cleaned, "\"", "");
         StringReplace(cleaned, " ", "");
         if(cleaned != "" && cleaned != g_instrumentListCsv)
         {
            g_instrumentListCsv = cleaned;
            RebuildSymbolContexts(g_instrumentListCsv);
         }
      }
   }

   string cmdsRaw = JsonExtractRawValue(resp, "pendingCommands");
   int searchPos = 0;
   while(true)
   {
      int idKeyPos = StringFind(cmdsRaw, "\"id\":\"", searchPos);
      if(idKeyPos < 0) break;
      int idEnd = StringFind(cmdsRaw, "\"", idKeyPos + 6);
      if(idEnd < 0) break;
      string cmdId = StringSubstr(cmdsRaw, idKeyPos + 6, idEnd - (idKeyPos + 6));
      string cmdType = "";
      int cmdKeyPos = StringFind(cmdsRaw, "\"command\":\"", idKeyPos);
      if(cmdKeyPos > 0)
      {
         int cmdEnd = StringFind(cmdsRaw, "\"", cmdKeyPos + 11);
         if(cmdEnd > 0) cmdType = StringSubstr(cmdsRaw, cmdKeyPos + 11, cmdEnd - (cmdKeyPos + 11));
      }

      if(cmdType == "CLOSE_ALL")
      {
         ExecuteCloseAllPositions();
         AcknowledgeCommand(cmdId, "Closed all EA positions on " + DopePlatformCode());
         g_lastCloudNote = "Executed CLOSE_ALL";
      }
      else if(cmdType == "START")
      {
         g_remoteRunning = true;
         AcknowledgeCommand(cmdId, "EA armed in " + g_strategyMode + " mode (" + DopePlatformCode() + ")");
         g_lastCloudNote = "Armed via Android/iOS";
      }
      else if(cmdType == "STOP")
      {
         g_remoteRunning = false;
         AcknowledgeCommand(cmdId, "EA paused remotely (" + DopePlatformCode() + ")");
         g_lastCloudNote = "Paused via Android/iOS";
      }
      else if(cmdType == "SYNC_CONFIG")
      {
         AcknowledgeCommand(cmdId, "Synced strategy " + g_strategyMode + " & risk settings");
         g_lastCloudNote = "Synced config";
      }
      searchPos = idEnd + 1;
   }
}

string FormatIsoUtc(const datetime t)
{
   string iso = TimeToString(t, TIME_DATE | TIME_SECONDS);
   StringReplace(iso, ".", "-");
   StringReplace(iso, " ", "T");
   return iso + "Z";
}

string BuildOpenPositionsJson()
{
   string json = "[";
   bool first = true;
#ifdef __MQL5__
   for(int i = PositionsTotal() - 1; i >= 0; i--)
   {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0) continue;
      if((int)PositionGetInteger(POSITION_MAGIC) != InpMagicNumber) continue;

      string sym     = PositionGetString(POSITION_SYMBOL);
      string side    = (PositionGetInteger(POSITION_TYPE) == POSITION_TYPE_BUY) ? "BUY" : "SELL";
      double lots    = PositionGetDouble(POSITION_VOLUME);
      double openPx  = PositionGetDouble(POSITION_PRICE_OPEN);
      double curPx   = PositionGetDouble(POSITION_PRICE_CURRENT);
      double sl      = PositionGetDouble(POSITION_SL);
      double tp      = PositionGetDouble(POSITION_TP);
      double profit  = PositionGetDouble(POSITION_PROFIT) + PositionGetDouble(POSITION_SWAP);
      string isoOpen = FormatIsoUtc((datetime)PositionGetInteger(POSITION_TIME));

      if(!first) json += ",";
      first = false;
      json += StringFormat(
         "{\"ticket\":\"%s\",\"symbol\":\"%s\",\"side\":\"%s\",\"lots\":%.2f,\"openPrice\":%.5f,\"currentPrice\":%.5f,\"stopLoss\":%.5f,\"takeProfit\":%.5f,\"profit\":%.2f,\"openedAt\":\"%s\"}",
         IntegerToString((long)ticket), JsonEscape(sym), side, lots, openPx, curPx, sl, tp, profit, isoOpen
      );
   }
#else
   for(int i = OrdersTotal() - 1; i >= 0; i--)
   {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES)) continue;
      if(OrderMagicNumber() != InpMagicNumber) continue;
      if(OrderType() != OP_BUY && OrderType() != OP_SELL) continue;

      double ask = 0.0, bid = 0.0;
      DopeGetQuotes(OrderSymbol(), ask, bid);
      double curPx   = (OrderType() == OP_BUY) ? bid : ask;
      string side    = (OrderType() == OP_BUY) ? "BUY" : "SELL";
      double profit  = OrderProfit() + OrderSwap() + OrderCommission();
      string isoOpen = FormatIsoUtc(OrderOpenTime());

      if(!first) json += ",";
      first = false;
      json += StringFormat(
         "{\"ticket\":\"%s\",\"symbol\":\"%s\",\"side\":\"%s\",\"lots\":%.2f,\"openPrice\":%.5f,\"currentPrice\":%.5f,\"stopLoss\":%.5f,\"takeProfit\":%.5f,\"profit\":%.2f,\"openedAt\":\"%s\"}",
         IntegerToString(OrderTicket()), JsonEscape(OrderSymbol()), side, OrderLots(), OrderOpenPrice(), curPx, OrderStopLoss(), OrderTakeProfit(), profit, isoOpen
      );
   }
#endif
   json += "]";
   return json;
}

string BuildClosedTradesJson(double &todayClosedPnl)
{
   todayClosedPnl = 0.0;
   MqlDateTime nowStruct;
   TimeToStruct(TimeCurrent(), nowStruct);
   nowStruct.hour = 0; nowStruct.min = 0; nowStruct.sec = 0;
   datetime dayStart = StructToTime(nowStruct);
   datetime fromTime = TimeCurrent() - 7 * 86400;

   string json = "[";
   bool first = true;
   int emitted = 0;

#ifdef __MQL5__
   if(!HistorySelect(fromTime, TimeCurrent()))
      return "[]";

   int total = HistoryDealsTotal();
   for(int i = total - 1; i >= 0 && emitted < 25; i--)
   {
      ulong dealTicket = HistoryDealGetTicket(i);
      if(dealTicket == 0) continue;
      if((int)HistoryDealGetInteger(dealTicket, DEAL_MAGIC) != InpMagicNumber) continue;
      if(HistoryDealGetInteger(dealTicket, DEAL_ENTRY) != DEAL_ENTRY_OUT) continue;

      double netProfit = HistoryDealGetDouble(dealTicket, DEAL_PROFIT)
                       + HistoryDealGetDouble(dealTicket, DEAL_SWAP)
                       + HistoryDealGetDouble(dealTicket, DEAL_COMMISSION);
      datetime closeTime = (datetime)HistoryDealGetInteger(dealTicket, DEAL_TIME);
      if(closeTime >= dayStart)
         todayClosedPnl += netProfit;

      string sym     = HistoryDealGetString(dealTicket, DEAL_SYMBOL);
      long dealType  = HistoryDealGetInteger(dealTicket, DEAL_TYPE);
      string side    = (dealType == DEAL_TYPE_SELL) ? "BUY" : "SELL";
      double lots    = HistoryDealGetDouble(dealTicket, DEAL_VOLUME);
      double closePx = HistoryDealGetDouble(dealTicket, DEAL_PRICE);
      string isoCls  = FormatIsoUtc(closeTime);

      if(!first) json += ",";
      first = false;
      emitted++;
      json += StringFormat(
         "{\"ticket\":\"%s\",\"symbol\":\"%s\",\"side\":\"%s\",\"lots\":%.2f,\"openPrice\":%.5f,\"closePrice\":%.5f,\"profit\":%.2f,\"openedAt\":\"%s\",\"closedAt\":\"%s\"}",
         IntegerToString((long)dealTicket), JsonEscape(sym), side, lots, closePx, closePx, netProfit, isoCls, isoCls
      );
   }
#else
   int total = OrdersHistoryTotal();
   for(int i = total - 1; i >= 0 && emitted < 25; i--)
   {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_HISTORY)) continue;
      if(OrderMagicNumber() != InpMagicNumber) continue;
      if(OrderType() != OP_BUY && OrderType() != OP_SELL) continue;
      datetime closeTime = OrderCloseTime();
      if(closeTime < fromTime) continue;

      double netProfit = OrderProfit() + OrderSwap() + OrderCommission();
      if(closeTime >= dayStart)
         todayClosedPnl += netProfit;

      string side    = (OrderType() == OP_BUY) ? "BUY" : "SELL";
      string isoOpen = FormatIsoUtc(OrderOpenTime());
      string isoCls  = FormatIsoUtc(closeTime);

      if(!first) json += ",";
      first = false;
      emitted++;
      json += StringFormat(
         "{\"ticket\":\"%s\",\"symbol\":\"%s\",\"side\":\"%s\",\"lots\":%.2f,\"openPrice\":%.5f,\"closePrice\":%.5f,\"profit\":%.2f,\"openedAt\":\"%s\",\"closedAt\":\"%s\"}",
         IntegerToString(OrderTicket()), JsonEscape(OrderSymbol()), side, OrderLots(), OrderOpenPrice(), OrderClosePrice(), netProfit, isoOpen, isoCls
      );
   }
#endif
   json += "]";
   return json;
}

void SendHeartbeat()
{
   string headers = "Content-Type: application/json\r\nX-Dope-EA-Key: " + InpTerminalToken + "\r\n";
   double balance = AccountInfoDouble(ACCOUNT_BALANCE);
   double equity  = AccountInfoDouble(ACCOUNT_EQUITY);
   long   login   = AccountInfoInteger(ACCOUNT_LOGIN);
   string srv     = AccountInfoString(ACCOUNT_SERVER);
   string acctStr = IntegerToString(login);
   string masked  = StringLen(acctStr) > 4 ? "****" + StringSubstr(acctStr, StringLen(acctStr) - 4) : "****";

   double todayClosedPnl = 0.0;
   string openJson   = BuildOpenPositionsJson();
   string closedJson = BuildClosedTradesJson(todayClosedPnl);
   double floating   = equity - balance;
   double dailyPnl   = todayClosedPnl + floating;

   string payload = StringFormat(
      "{\"platform\":\"%s\",\"terminalBuild\":\"%d\",\"brokerServer\":\"%s\",\"accountMasked\":\"%s\",\"balance\":%.2f,\"equity\":%.2f,\"dailyPnl\":%.2f,\"openPositions\":%s,\"closedTrades\":%s}",
      DopePlatformCode(),
      (int)TerminalInfoInteger(TERMINAL_BUILD),
      JsonEscape(srv),
      JsonEscape(masked),
      balance,
      equity,
      dailyPnl,
      openJson,
      closedJson
   );

   char postData[], result[];
   string resultHeaders;
   StringToCharArray(payload, postData, 0, StringLen(payload));
   int status = WebRequest("POST", InpApiBaseUrl + "/heartbeat", headers, 5000, postData, result, resultHeaders);
   if(status == 200)
   {
      g_lastHeartbeatTime = TimeCurrent();
      ParseSyncResponse(CharArrayToString(result));
   }
   else
   {
      g_lastCloudNote = "HTTP " + IntegerToString(status) + " (Allow WebRequest URL)";
      Print("[DOPE EA] Heartbeat HTTP ", status, " — check Tools -> Options -> Expert Advisors -> Allow WebRequest: ", InpApiBaseUrl);
   }
}

void RenderChartHud()
{
   if(!InpShowChartHud) return;
   string guardLabel = g_dailyGuardTripped ? "LOSS HALT" : (g_dailyTargetReached ? "PROFIT LOCK" : "OK");
   string hud = StringFormat(
      "DOPE FOREVER SCALPER EA v2.2 (%s) | %s\n"
      "State: %s | Mode: %s | Symbols: %d\n"
      "Lot Mode: %s | SL/TP: %d/%d pips | Open: %d/%d\n"
      "Guards: Spread<=%.1fp | TP1:50%% | BE:%s | Trail:%s | Daily:%s\n"
      "Cloud Sync: %s",
      DopePlatformCode(),
      (g_cloudSyncedOnce ? "CLOUD CONNECTED" : "CONNECTING..."),
      (g_remoteRunning ? "RUNNING" : "PAUSED"),
      g_strategyMode,
      g_symbolCount,
      (g_useAutoLot ? StringFormat("Auto %.2f%%", g_riskPercent) : StringFormat("Fixed %.2f", g_fixedLotSize)),
      g_stopLossPips,
      g_takeProfitPips,
      CountOpenEaPositions(),
      g_maxPositions,
      g_maxSpreadPips,
      (g_enableBreakeven ? "ON" : "OFF"),
      (g_enableTrailingStop ? "ON" : "OFF"),
      guardLabel,
      g_lastCloudNote
   );
   Comment(hud);
}

//+------------------------------------------------------------------+
//| Expert Lifecycle (MT4 + MT5)                                     |
//+------------------------------------------------------------------+
int OnInit()
{
   if(StringFind(InpTerminalToken, "dope_ea_") != 0)
   {
      Alert("[DOPE EA] Paste your one-time InpTerminalToken from DOPE CLOUD TRADING -> ADD KEYS -> MT4/MT5 Terminal Key.");
      return(INIT_PARAMETERS_INCORRECT);
   }

   g_strategyMode        = InpDefaultStrategyMode;
   g_useAutoLot          = InpDefaultAutoLot;
   g_riskPercent         = InpDefaultRiskPercent;
   g_fixedLotSize        = InpDefaultFixedLot;
   g_maxPositions        = InpDefaultMaxPositions;
   g_stopLossPips        = InpDefaultStopLossPips;
   g_takeProfitPips      = InpDefaultTakeProfitPips;
   g_dailyLossLimitPct   = InpDefaultDailyLossPct;
   g_maxSpreadPips       = InpDefaultMaxSpreadPips;
   g_useSessionFilter    = InpDefaultSessionFilter;
   g_sessionStartHourUtc = InpDefaultStartHourUtc;
   g_sessionEndHourUtc   = InpDefaultEndHourUtc;
   g_enableBreakeven     = InpDefaultBreakeven;
   g_enableTrailingStop  = InpDefaultTrailingStop;
   g_instrumentListCsv   = InpDefaultInstruments;

   UpdateDailyEquityBaseline();
   RebuildSymbolContexts(g_instrumentListCsv);
   EventSetTimer(MathMax(5, InpHeartbeatSec));
   SendHeartbeat();
   RenderChartHud();
   return(INIT_SUCCEEDED);
}

void OnDeinit(const int reason)
{
   EventKillTimer();
   ReleaseAllHandles();
   Comment("");
}

void OnTimer()
{
   UpdateDailyEquityBaseline();
   SendHeartbeat();
   RenderChartHud();
}

void OnTick()
{
   UpdateDailyEquityBaseline();
   ManageOpenPositions();

   if(!g_remoteRunning) return;
   if(g_dailyGuardTripped || g_dailyTargetReached) return;
   if(!TerminalInfoInteger(TERMINAL_TRADE_ALLOWED) || !MQLInfoInteger(MQL_TRADE_ALLOWED)) return;
   if(!IsTradingWindowOpen()) return;
   if(CountOpenEaPositions() >= g_maxPositions) return;

   datetime nowTime = TimeCurrent();
   for(int i = 0; i < g_symbolCount; i++)
   {
      if(CountOpenEaPositions() >= g_maxPositions) break;

      string sym = g_symbols[i].brokerSymbol;
      if(InpOneTradePerSymbol && CountOpenEaPositions(sym) > 0) continue;
      if(InpCooldownMinutes > 0 && g_symbols[i].lastTradeTime > 0 &&
         (nowTime - g_symbols[i].lastTradeTime) < (InpCooldownMinutes * 60))
         continue;

      datetime barTime = iTime(sym, PERIOD_M5, 0);
      if(barTime == 0 || barTime == g_symbols[i].lastBarTime) continue;
      g_symbols[i].lastBarTime = barTime;

      int signal = EvaluateSignal(g_symbols[i]);
      if(signal != 0 && OpenManagedTrade(sym, signal))
         g_symbols[i].lastTradeTime = nowTime;
   }
}
`;
}
