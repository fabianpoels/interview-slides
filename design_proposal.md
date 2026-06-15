# Part 2: Design proposal

## 1. User authentication + authorization

If we want to be able to restrict access when the maximum amount of seats is reached or a license expries, both the front - and backend (of the existing on-premise product) need to have authentication + authorization mechanisms in place. Considering the maturity of the product, I will assume this is already the case.

Should that not be the case, we would need to minimally add:

- user registration / login on frontend
- authenticated REST API endpoints
- user roles

## 2. License

The complexity of the licensing model depends heavily on the constraints. Do we expect the licensing server to be completely air-gapped, or can we require it to communicate with an external, 'central' server? I will assume the more complex scenario.

### License representation

As we have no secure way of delivering a license to our application, we must ensure the licensing server can autonomously:

- validate the origin of the license
- validate the license has not been tampered with

The clear paradigm for this sort of problem is **asymmetric cryptography**: the application holds the public key, while licenses are signed with the private key. To also prevent a license from being used by multiple clients, we should ideally have a specific keypair per client.

The minimal data that should be present inside the license so that it is self-contained:

- issuer
- issue date
- seat limit
- expiration date

For future-proofing this miminal datamodel, I would also opt for adding a version number. It's inevitable the licensing needs evolve over time, so a version number makes it easier to parse each iteration of a license in the appropriate way.

Examples of potential additions:

- usage limits
- feature limits

Using python and pydantic, we could represent a mimimal license as follows:

```python
from pydantic import BaseModel
class License(BaseModel):
    version: str
    issuer: str
    issue_ts: int
    seat_limit: int
    expiration_ts: int
```

### Signing & validation

There are multiple options for implementing the required assymetric signing, each with their advantages and tradeoffs:

#### Minimal Ed25519 mechanism

A minimal, custom implementation could work as follows. Note that this code is just an example and that it should be extended for actual use (error handling, handling invalid signature,...):

```python
import base64
from cryptography.hazmat.primitives.asymmetric.ed25519 import (
    Ed25519PrivateKey,
    Ed25519PublicKey,
)

def _b64_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def _b64_decode(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def issue(lic: License, private_key: Ed25519PrivateKey) -> str:
    payload = lic.model_dump_json().encode("utf-8")
    signature = private_key.sign(payload)
    return f"{_b64_encode(payload)}.{_b64_encode(signature)}"


def verify(token: str, public_key: Ed25519PublicKey) -> License:
    payload_b64, sig_b64 = token.split(".")
    payload = _b64_decode(payload_b64)
    public_key.verify(_b64_decode(sig_b64), payload)
    return License.model_validate_json(payload)
```

Pro's:

- minimal dependencies
- full freedom to customize if the requirements evolve over time

Cons:

- vulnerable to pitfalls that libraries might solve out of the box
- bigger code surface

#### Existing libraries

Some exisiting libraries/mechanisms offer a comparable implementation:

- JWT/JWS
- PASETO

#### Enterprise solution

The comparable enterprise solution would be using X.509 signed certificates.

### Creation & delivery

To avoid any manual license creation or key management, an internal tool for handling these responsiblities is also a requirement. This tool/application should be aware of clients/deployments, so that licenses can be linked to those. This requirement overlaps with the functionality of the licensing server, so I would include this functionlity in the licensing server.

## 3. License enforcing

To enforce the restrictions of the license (or lack of one), the current on-premise solution needs to be updated. As mentioned in the beginning, I'm assuming there is already user authentication and management in place in the current application.

The backend needs the appropriate validation logic on endpoints that write data, while readonly endpoints can serve the data as before , eg:

```python

async def get_current_user() -> User:
    # authentication logic
    return user

async def require_active_license(user: User = Depends(get_current_user)) -> User:
    has_active_license = await fetch_license(user)
    if not has_active_license:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No active license for this user",
        )
    return user

@app.get("/detection-results")
async def detection_results(user: User = Depends(get_current_user)):
    ...
    return {"results": results}

@app.post("/run-detection")
async def run_detection(user: User = Depends(require_active_license)):
    ...
    return {...}

```
