Feature: View an order
  A shopper opens an order by its reference. "Mug" costs 9.50 EUR.

  Background:
    Given the shop sells "Mug" at 9.50 EUR with stock 3

  @REQ-01
  Scenario: Open an order without sign-in
    Given order "ORD-A" exists
    When the shopper opens the order page of "ORD-A"
    Then the order answer has the status 200

  @REQ-05
  Scenario: Payment state is current
    Given order "ORD-A" exists
    And the shopper opens the order page of "ORD-A"
    And the payment state of "ORD-A" changed to "paid"
    When the shopper opens the order page of "ORD-A"
    Then the order page shows "paid"

  @REQ-06
  Scenario Outline: Order not found
    When the shopper opens the order page with the reference "<reference>"
    Then the order answer has the status 404
    And the order page shows "Order not found"

    Examples:
      | reference                |
      | AbCdEfGhIjKlMnOpQrStUv   |
      | abc                      |

  @REQ-06
  Scenario: Order deleted at 30 days
    Given order "ORD-A" exists
    And the cleanup of 30 days ran
    When the shopper opens the order page of "ORD-A"
    Then the order answer has the status 404
    And the order page shows "Order not found"

  @REQ-07
  Scenario: Unknown and malformed references look the same
    When the shopper opens the order page with the reference "AbCdEfGhIjKlMnOpQrStUv"
    And the shopper opens the order page with the reference "abc"
    Then both order answers have the same status, headers and body bytes

  @REQ-09
  Scenario: Opening the page changes nothing
    Given order "ORD-A" exists
    When the shopper opens the order page of "ORD-A" 5 times
    Then the order, the payment state and the stock of "Mug" are the same as before

  @REQ-11
  Scenario Outline: Privacy headers
    Given order "ORD-A" exists
    When the shopper opens the order page with the reference "<reference>"
    Then the order answer has the header "X-Robots-Tag" with "noindex"
    And the order answer has the header "Cache-Control" with "no-store"
    And the order answer has the header "Referrer-Policy" with "no-referrer"

    Examples:
      | reference                |
      | ORD-A                    |
      | abc                      |
