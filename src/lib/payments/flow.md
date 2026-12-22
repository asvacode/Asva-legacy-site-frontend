### First Draft
- Click on `Proceed to Payment`
- Create `order_key` or get existing order key and save it
- Use the `order_key` as an idempotency key when creating (or fetching) the order
- Check the status of the order
    - If the order has `SUCCEEDED`, then alert the user that they have already paid for this. Then clear the order key
    - If the order is still `PENDING`. then simply return the `InitializeOrder` object
    - If the order has `FAILED`, then alert the user that they should try again and clear the order key
- In the case that the payment is allowed to proceed, then send the order id to the payment function



### Second Draft
- Click on `Proceed to Payment`
- Scan for an existing `order_key`.
    - If found, verify the fingerprint with the existing fingerprint
        - If finger print is different, clear existing order key, create new fingerprint and `order_key` and return order key
        - Else return `order_key`
    - Else create new fingerprint and `order_key`. Return `order_key`
- Send a request to the backend with the `order_key` as the idempotency key
- Check the status of the returned `Order`.
    
    ---
    Case I: Status=`FAILED`, `CANCELLED`, `EXPIRED`
    - Clear the order key
    - Create a new order key with the fingerprint
    - Send the request to the backend (you can go back to the step on line 20)
    
    ---
    Case II: Status=`PENDING`
    - retrieve the order id
    - Proceed to payments

    ---
    Case III: 5xx status code
    - Keep the key

    ---
    Case IV: 409 status code (Meaning that the idempotency key is in use for a different order)
    - Clear the order key
    - Create a new order key with the fingerprint
    - Send the request to the backend once more (you can go back to the step on line 20)

N: Reaching here means that the order was successfully retrieved with it's order ID
- use the `setOrderId` function in the sign up step to set the order id to the returned order id

In the paystack step:

- call the `usePaystackCheckout` hook and pass the order_id
 
In the Initialize Payment function

- generate a payment key using the 

### Third Draft (Using Python for pseudocode)
```python

order_key, stored_fingerprint = get_saved_order_key()
if order_key:
    if stored_fingerprint != current_fingerprint:
        order_key = generate_order_key(current_fingerprint)
        clear_order_key()
        save_order_key(order_key, current_fingerprint)
else:
    order_key = generate_order_key(current_fingerprint)


response = request_to_backend(order_key)
order = None
retry_limit = 2
retries = 0

while retries < retry_limit:
    if response.status_code > 500:
        response = request_to_backend(order_key)
        retries += 1
        continue
    
    if response.status_code == 409:
        clear_order_key()
        order_key = generate_order_key(current_fingerprint)
        save_order_key(order_key, current_fingerprint)
        response = request_to_backend(order_key)
        retries += 1
        continue
    
    order = response.order
    
    if order.status in ('FAILED', 'EXPIRED', 'CANCELLED'):
        clear_order_key()
        order_key = generate_order_key(current_fingerprint)
        save_order_key(order_key, current_fingerprint)
        response = request_to_backend(order_key)
        retries += 1
        continue
    
    if order.status in ('SUCCEEDED'):
        clear_order_key()
        payment_successful() # alert the user that the order has been succesfully completed
        return 
    
    if order.status in ('PENDING'):
        break

if retries == retry_limit:
    try_again_later() # tell the user to try again later
    return 

payment_key, saved_fingerprint = get_payment_key()
if payment_key:
    if saved_fingerprint != current_fingerprint:
        payment_key = generate_payment_key(current_fingerprint)
        clear_payment_key()
        save_payment_key(payment_key, current_fingerprint)
else:
    payment_key = generate_payment_key(current_fingerprint)

# continue with the current payment flow

```



## Fourth Draft
```python

order_key, stored_fingerprint = get_saved_order_key()
if order_key:
    if stored_fingerprint != current_fingerprint:
        order_key = generate_order_key(current_fingerprint)
        clear_order_key()
        save_order_key(order_key, current_fingerprint)
else:
    order_key = generate_order_key(current_fingerprint)


response = request_to_backend(order_key)
order = None
retry_limit = 2
retries = 0

while retries < retry_limit:
    if response.status_code > 500:
        response = request_to_backend(order_key)
        retries += 1
        continue
    
    if response.status_code == 409:
        clear_order_key()
        order_key = generate_order_key(current_fingerprint)
        save_order_key(order_key, current_fingerprint)
        response = request_to_backend(order_key)
        retries += 1
        continue
    
    order = response.order
    
    if order.status in ('FAILED', 'EXPIRED', 'CANCELLED'):
        clear_order_key()
        order_key = generate_order_key(current_fingerprint)
        save_order_key(order_key, current_fingerprint)
        response = request_to_backend(order_key)
        retries += 1
        continue
    
    if order.status in ('SUCCEEDED', 'PARTIALLY_REFUNDED', 'REFUNDED'):
        clear_order_key()
        clear_payment_key()
        payment_successful() # alert the user that the order has been succesfully completed
        return 
    
    if order.status in ('PENDING'):
        break

if retries == retry_limit and order.status not in ('PENDING', ):
    if order.status in ('SUCCEEDED', 'PARTIALLY_REFUNDED', 'REFUNDED'):
        clear_order_key()
        clear_payment_key()
        payment_successful() # alert the user that the order has been paid
        return
    
    if order.status in ('FAILED', 'EXPIRED', 'CANCELLED'):
        try_again_later() # tell the user to try again later
        return 



# continue with the current payment flow

```


### Fifth Draft
```python

order_key, stored_fingerprint = get_saved_order_key()
if order_key:
    if stored_fingerprint != current_fingerprint:
        order_key = generate_order_key(current_fingerprint)
        clear_order_key()
        save_order_key(order_key, current_fingerprint)
else:
    order_key = generate_order_key(current_fingerprint)


response = request_to_backend(order_key)
order = None
retry_limit = 2
retries = 0

while retries < retry_limit:
    if response.status_code > 500:
        response = request_to_backend(order_key)
        retries += 1
        continue
    
    if response.status_code == 409:
        clear_order_key()
        order_key = generate_order_key(current_fingerprint)
        save_order_key(order_key, current_fingerprint)
        response = request_to_backend(order_key)
        retries += 1
        continue
    
    order = response.order
    
    if order.status in ('FAILED', 'EXPIRED', 'CANCELLED'):
        clear_order_key()
        order_key = generate_order_key(current_fingerprint)
        save_order_key(order_key, current_fingerprint)
        response = request_to_backend(order_key)
        retries += 1
        continue
    
    if order.status in ('SUCCEEDED', 'PARTIALLY_REFUNDED', 'REFUNDED'):
        clear_order_key()
        clear_payment_key()
        payment_successful() # alert the user that the order has been succesfully completed
        return 
    
    if order.status in ('PENDING'):
        break

if retries == retry_limit and order.status not in ('PENDING', ):
    if order.status in ('SUCCEEDED', 'PARTIALLY_REFUNDED', 'REFUNDED'):
        clear_order_key()
        clear_payment_key()
        payment_successful() # alert the user that the order has been paid
        return
    
    if order.status in ('FAILED', 'EXPIRED', 'CANCELLED'):
        try_again_later() # tell the user to try again later
        return 



# continue with the current payment flow
```

### Fifth Draft
```python

# ---- Step 1: order ----
order_key = resolve_order_key(current_fingerprint)
# reuse the saved key if its fingerprint matches, otherwise create and save a new one

order_retries = 0
key_replaced = false

while True:
    response = post_order(order_key)

    if response is 2xx:
        order = response.body
        if order.status == PENDING:
            break                                   # keep order key, go to payment

        if order.status in [SUCCEEDED, PARTIALLY_REFUNDED, REFUNDED]:
            clear_order_key(); clear_payment_key()
            show_already_paid(); return

        if order.status in [FAILED, CANCELLED, EXPIRED]:
            clear_order_key(); clear_payment_key()
            if key_replaced: show_try_again_later(); return
            order_key = new_order_key(current_fingerprint)
            save_order_key(order_key, current_fingerprint)
            key_replaced = true
            continue

        log_unexpected_status(); show_try_again_later(); return

    if status in [408, 429] or status >= 500:
        if order_retries >= 2: show_try_again_later(); return    # keep keys
        order_retries += 1
        continue                                                 # same key

    if status == 409:                               # KEY_CONFLICT only
        log_bug()
        if key_replaced: show_try_again_later(); return
        clear_order_key()
        order_key = new_order_key(current_fingerprint)
        save_order_key(order_key, current_fingerprint)
        key_replaced = true
        continue

    if status in [401, 403]:
        show_sign_in_prompt(); return                            # keep keys

    # other 4xx (400, 404, 422): request rejected
    clear_order_key(); clear_payment_key()
    show_error(response.message); return


# ---- Step 2: payment ----
payment_key = get_saved_payment_key(order.order_id)
if payment_key is null:
    payment_key = new_payment_key()
    save_payment_key(payment_key, order.order_id)
# reused until this attempt resolves

pay_retries = 0

loop:
    response = post_payment(order.order_id, payment_key)

    if response is 2xx:
        payment = response.body
        if payment.status in [PENDING, PROCESSING] and payment.access_code:
            open_paystack_popup(payment.access_code)
            return                                               # keep payment key

        # terminal payment, such as a decline
        clear_payment_key()
        refresh_order_status()
        show_pay_button_or_result()                              # no automatic retry
        return

    if status in [408, 429] or status >= 500:
        if pay_retries >= 2: show_try_again_later(); return      # keep keys
        pay_retries += 1
        continue                                                 # same key

    if status == 409:
        code = response.error_code

        if code == IN_FLIGHT:
            clear_payment_key()                                  # this key created nothing
            order = refresh_order_status()                       # keep order key
            if order.current_payment.access_code:
                open_paystack_popup(order.current_payment.access_code)
            else:
                show_attempt_in_progress()
            return

        if code == EXHAUSTED:
            clear_order_key(); clear_payment_key()
            show_start_again(); return

        if code == INELIGIBLE:
            clear_payment_key()
            refresh_order_status()
            return

        log_unexpected_conflict()
        clear_payment_key()
        show_try_again_later(); return

    if status in [401, 403]:
        show_sign_in_prompt(); return                            # keep keys

    if status == 404:
        clear_order_key(); clear_payment_key()
        show_error("Order not found."); return

    # other 4xx (400, 422): definitive rejection for this attempt
    clear_payment_key()
    show_error(response.message); return

```

## Implemented frontend behavior

- `sessionStorage` stores one JSON entry at `asva:checkout:order` containing both the order key and its checkout fingerprint. Payment keys are stored separately at `asva:checkout:payment:<order-id>`.
- The order key remains through pending orders, retries, authentication prompts, and transient failures. It is cleared for paid orders, rejected requests, exhausted attempts, and missing orders. A terminal order is replaced once; payment keys are cleared when their order is resolved or discarded.
- Payment keys remain through transient retries and popup close. They are cleared after a terminal payment response, `IN_FLIGHT`, `INELIGIBLE`, `EXHAUSTED`, a definitive rejected attempt, or a confirmed paid order.
- Storage access failures fall back to in-memory keys for the current page lifetime.

The client expects order creation at `POST /api/payments/orders` with an order object either at the response root or under `order`; the object has `order_id` (or `id`) and `status`. Payment creation at `POST /api/payments/initialize` accepts `order_id` and `idempotency_key`; its response has `status` and `access_code` either at the root or under `payment`. Order refresh uses `GET /api/payments/orders/<order-id>` and reads an optional `current_payment.access_code` for an `IN_FLIGHT` response. Error codes may appear as `code`, `error_code`, or `error.code`.