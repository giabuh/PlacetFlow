#!/bin/sh
# SPDX-License-Identifier: Apache-2.0
# Example over the cold tier: approved spending by department per month, read from the Parquet files only.
. "$(dirname "$0")/common.sh"
{ prelude; cat <<SQL
SELECT year, month, don_vi, count(*) AS so_phieu, sum(so_tien) AS tong_tien
FROM read_parquet('s3://$LAKE_BUCKET/so_chi_cu/*/*/*.parquet', hive_partitioning = true)
WHERE ket_qua = 'duyet'
GROUP BY ALL ORDER BY year, month, don_vi;
SQL
} | duckdb -bail
