-- Read only. Run independently on the Mainnet automation and Testnet oracle databases.
-- First full UTC interval after Preview 50. The right endpoint is exclusive.
WITH window(lo,hi) AS (VALUES(5993866,5994730)),
samples AS (
 SELECT a.chain,a.slot,completed,
 json_extract(body,'$.elapsedMs') AS ms,
 CASE WHEN json_extract(body,'$.release236')=1
  AND json_extract(body,'$.ledger.verifiedDeployment')=1 AND json_extract(body,'$.market.prices.agree')=1
  AND json_extract(body,'$.management.floor') IS NOT NULL AND json_extract(body,'$.publicSwaps.members')=4
  AND json_extract(body,'$.publicSwaps.configured')=1 AND json_extract(body,'$.writes')=0
  AND json_extract(body,'$.historyError') IS NULL AND json_extract(body,'$.eventError') IS NULL THEN 1 ELSE 0 END AS ok,
 json_extract(body,'$.publicSwaps.members') AS members,json_extract(body,'$.publicSwaps.serial') AS serial,
 json_extract(body,'$.controls.generation') AS generation,json_extract(body,'$.crossCheck') AS native,
 EXISTS (SELECT 1 FROM v5_final236 f WHERE f.chain=a.chain AND f.slot=a.slot AND f.hash=json_extract(a.body,'$.ledger.head.hash')) AS sealed
 FROM activation_samples a,window WHERE slot>=lo AND slot<hi
), runs AS (
 SELECT *,lag(ok) OVER w AS previous,lag(slot) OVER w AS prior_slot,
 row_number() OVER (ORDER BY ms) AS rn,count(*) OVER () AS n
 FROM samples WINDOW w AS (PARTITION BY chain ORDER BY slot)
), calls AS (
 SELECT *,row_number() OVER (ORDER BY ms) AS rn,count(*) OVER () AS n
 FROM v5_proof_metrics236,window WHERE stamp>=lo*300000 AND stamp<hi*300000
)
SELECT chain,count(*) AS samples,864-count(*) AS missing,sum(ok) AS complete_reads,
 sum(1-ok) AS degraded,sum(ok=1 AND (previous=0 OR prior_slot<slot-1)) AS recovered,
 round(avg(ms),1) AS mean_ms,max(CASE WHEN rn=(95*n+99)/100 THEN ms END) AS p95_ms,
 sum(members=4) AS four_members,sum(sealed) AS checkpoints,sum(native LIKE 'NATIVE_%') AS native_reports,
 count(DISTINCT serial) AS service_versions,count(DISTINCT generation) AS safety_generations,
 (SELECT count(*) FROM calls) AS proof_requests,(SELECT sum(ok) FROM calls) AS proofs_issued,
 (SELECT round(avg(ms),1) FROM calls) AS proof_mean_ms,
 (SELECT ms FROM calls WHERE rn=(95*n+99)/100) AS proof_p95_ms,
 datetime(min(completed)/1000,'unixepoch') AS first_report,datetime(max(completed)/1000,'unixepoch') AS last_report
FROM runs GROUP BY chain;
