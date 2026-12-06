#!/bin/bash
# Chạy toàn bộ bất biến sổ cái; in số vi phạm của từng mục; exit 1 nếu có vi phạm.
DIR="$(cd "$(dirname "$0")" && pwd)"
export PGPASSWORD="${DB_PASSWORD:-IFMS}"
OUT=$(psql -h localhost -U "${DB_USERNAME:-IFMSadmin}" -d IFMSdb -X -q -A -F' | ' -f "$DIR/invariants.sql" 2>&1)
echo "$OUT"
# Mỗi mục in header "== ..." rồi tên cột; vi phạm là các dòng dữ liệu sau tên cột
VIOL=$(echo "$OUT" | awk '/^== /{h=1;next} h==1{h=2;next} h==2 && NF>0 {c++} END{print c+0}')
echo "TONG_VI_PHAM=$VIOL"
[ "$VIOL" = "0" ]
