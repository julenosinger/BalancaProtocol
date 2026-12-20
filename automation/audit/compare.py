"""Local interactive check. The Alchemy API key is carried only by the child stdin."""
import getpass
import os
from pathlib import Path
import subprocess
import sys
import warnings

if len(sys.argv) != 2 or sys.argv[1] not in ("testnet", "mainnet"):
    sys.exit("Choose exactly one environment: testnet or mainnet")
network = sys.argv[1]
if not sys.stdin.isatty():
    sys.exit("Use an interactive terminal.")
warnings.simplefilter("error", getpass.GetPassWarning)
env = os.environ.copy()
for name in ("NODE_OPTIONS", "NODE_DEBUG", "NODE_DEBUG_NATIVE", "NODE_TLS_REJECT_UNAUTHORIZED",
             "NODE_EXTRA_CA_CERTS", "NODE_USE_ENV_PROXY", "SSLKEYLOGFILE"):
    env.pop(name, None)
key = getpass.getpass(network + " Alchemy API key only (hidden, never enter a wallet key): ")
result = subprocess.run(["node", str(Path(__file__).with_name("rpc.cjs")), "--compare", network],
                        input=key.encode(), env=env, check=False)
sys.exit(result.returncode)
