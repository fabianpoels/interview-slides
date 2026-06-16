# Part 2: Design proposal

## 1. User authentication + authorization

If we want to be able to restrict access when the maximum number of seats is reached or a license expires, both the front - and backend (of the existing on-premise product) need to have authentication + authorization mechanisms in place. Considering the maturity of the product, I will assume this is already the case.

Should that not be the case, we would need to minimally add:

- user registration / login on frontend
- authenticated REST API endpoints
- user roles

## 2. License

The complexity of the licensing model depends heavily on the constraints. Do we expect the on-premise application to be completely air-gapped, or can we require it to communicate with an external, central server? I will assume the more complex scenario, where the on-premise application has to be autonomous in handling licenses.

### License representation

As we have no secure way of delivering a license to our application, we must ensure the application can autonomously:

- validate the origin of the license
- validate the license has not been tampered with

The clear paradigm for this sort of problem is **asymmetric cryptography**: the application holds the public key, while licenses are signed with the private key. To also prevent a license from being used by multiple clients, we should ideally have a specific keypair per client.

The minimal data that should be present inside the license so that it is self-contained:

- issuer
- issue date
- seat limit
- expiration date

For future-proofing this minimal datamodel, I would also opt for adding a version number. It's inevitable the licensing needs evolve over time, so a version number makes it easier to parse each iteration of a license in the appropriate way.

Examples of potential additions:

- usage limits
- feature limits

Using python and pydantic, we could represent a minimal license as follows:

```python
from pydantic import BaseModel
class License(BaseModel):
    id: str
    version: str
    issuer: str
    issue_ts: int
    seat_limit: int
    expiration_ts: int
```

### Signing & validation

There are multiple options for implementing the required asymmetric signing, each with their advantages and tradeoffs:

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

Pros:

- minimal dependencies
- full freedom to customize if the requirements evolve over time

Cons:

- vulnerable to pitfalls that libraries might solve out of the box

#### Existing libraries

Some existing libraries/mechanisms offer a comparable implementation, ensuring security-reviewed defaults:

- JWT/JWS
- PASETO

An implementation using PASETO is very similar to the previous example:

```python
import pyseto
from pyseto import Key

def issue(lic: License, private_key: Key) -> str:
    payload = lic.model_dump_json().encode("utf-8")
    token = pyseto.encode(private_key, payload)
    return token.decode("ascii")


def verify(token: str, public_key: Key) -> License:
    decoded = pyseto.decode(public_key, token.encode("ascii"))
    return License.model_validate_json(decoded.payload)
```

#### Enterprise solution

The comparable enterprise-standard would be using X.509 signed certificates. Considerably more heavyweight and complex than previous options.

### Creation & delivery

To avoid any manual license creation or key management, an internal tool for handling these responsibilities is also a requirement. This tool/application should be aware of clients/deployments, so that licenses can be linked to those. This requirement overlaps with the functionality of the licensing server, so I would include this functionality in the licensing server.

The actual license artifact would be a string or file. Assuming our license signing strategy is solid, license distribution doesn't necessarily have to happen through encrypted or secure channels. Valid options:

- email, generated and sent through the licensing server. Either with the license artifact as content, or attached as a file
- single-use redeem page on the licensing server

Activating the license could be done through:

- a dedicated page on the frontend of the application
- placing the license file in a mounted directory of the docker compose

## 3. License enforcing

To enforce the restrictions of the license (or lack of one), the current on-premise solution needs to be updated. As mentioned in the beginning, I'm assuming there is already user authentication and management in place in the current application.

### Backend

The backend needs the appropriate validation logic on endpoints that write data, while readonly endpoints can serve the data as before, e.g.:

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

### Frontend

The frontend should also be made aware of the license state so the user can be provided with a good UX:

- blur/lock features which are no longer available without a valid license
- call to action on those elements, nudging the user to renew the license
- warning when an active license is close to its expiration date

### Further considerations

#### Seat / session management

Ideally, we offer the client flexibility to rotate seats between users. To make sure the license limitations are enforced, we should thus:

- clear authentication tokens/sessions for users whose seat has been removed
- ensure only a single authentication token/session exists for one user, preventing multiple logins for the same active seat

#### Clock tampering

Since we don't control the hardware our application is running on, a malicious client could potentially change the system time of the hardware and thus extend the lifetime of the license indefinitely. Considering we are running on a semi- or fully air-gapped system, relying on NTP might not resolve this threat. Tracking the "last time seen" can mitigate this problem, though it also comes with its own challenges or weak spots.

#### Private key storage

Keeping the signing keys private is essential to this setup. Diving into all the options and requirements merits a proposal on itself. The minimum level of security I would go for is using a managed KMS (e.g.: AWS KMS or Google Cloud KMS):

- private keys are encrypted with a master key and stored in the database
- the master key only lives in the KMS, not in our application
- encryption/decryption of stored keys happens via calls to the KMS

#### License revocation

In the current proposal, we have no way of revoking an active license. Assuming there is no way to push any sort of revocation to the application, using short-lived licenses is the only way to mitigate this problem.

## 4. Usage tracking

As previously mentioned, the licensing server should be aware of the different customers/deploys so it can track:

- licenses (issued, active, expired) per customer
- usage per customer

It's unlikely customers will allow inbound traffic to their hardware/servers, so the on-premise application should push usage data to the licensing server. This means the server is preferably cloud based, so it's accessible to all deploys.

### Data collection

Depending on the required level of detail regarding the usage data, multiple strategies for pushing/gathering data are possible:

#### streaming

Every relevant action/event in the application is immediately pushed to the licensing server. This enables live insights, but comes at the cost of significant traffic.

Handling the streaming data should be done through a streaming platform like RabbitMQ or Kafka, ensuring that handling incoming streams from multiple customers is handled efficiently.

#### bulk reporting

Usage data is cached/saved in the on-premise application. Periodically, the data is pushed in bulk to the licensing server. This doesn't allow for live insights, but makes it possible to push the data during low-traffic hours.

### Data handling

Handling of the data depends on the chosen method of collection. Kafka lends itself extremely well for processing and aggregating streams of data, but comes at a cost (more infrastructure to manage, more complex to set up and maintain).

A more basic approach would entail:

- storing every datapoint in a table
- calculated statistics are stored separately

Upon recalculation, warnings can be emitted if certain values exceed predefined customer limits:

- total volume exceeded
- volume / user exceeded
- seats exceeded (would indicate tampering)
- no new data received

## 5. Final proposal

### License

- signing / validating with PASETO
- keypair per customer/deploy

### Licensing server

- cloud-based application
- admin UI for Sensity customer support engineers/sales/devs
  - customer/key/license management
  - view usage statistics
- public REST API endpoints (though authenticated):
  - usage reporting
- private REST API endpoints for admin UI
  - customer management
  - key management
  - license management

### On-premise application

- customer 'admin' UI
  - license registration
  - user/seat management
- license validation with PASETO
- REST API endpoint guards
- worker tasks for pushing daily usage data to the licensing server

### Project planning

The MVP should consist at least of:

- licensing server that allows managing of customers and distribution of licenses
- on-premise application
  - accept and validate licenses
  - applies license restrictions to relevant API calls
  - cleanly 'degrades' the UI when license limits/expiration are reached

Everything else I would consider not essential for an initial rollout. If the signing and license restrictions are solid, we should not have to rely on usage reports to catch abuse.
