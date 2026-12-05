Feature: Change the shopping cart
  The browser posts its stored cart with each change. It stores the new cart
  only from data-cart. "Mug" costs 9.50 EUR with a stock of 5.

  Background:
    Given the shop sells "Mug" at 9.50 EUR with stock 5
    And the shop sells "Pan" at 20.00 EUR with stock 10

  @REQ-01
  Scenario Outline: Add a product
    Given the stored cart is empty
    When the shopper adds "Mug" with <given>
    Then the browser stores "Mug" with quantity <quantity>

    Examples:
      | given       | quantity |
      | no quantity | 1        |
      | quantity 3  | 3        |

  @REQ-02 @REQ-03
  Scenario: Add a product that is in the cart
    Given the stored cart has 2 "Mug"
    When the shopper adds "Mug" with quantity 1
    Then the browser stores "Mug" with quantity 3
    And the line "Mug" shows "9.50 EUR", quantity 3 and "28.50 EUR"

  @REQ-06
  Scenario: The cart is full
    Given the stored cart has 50 other cart lines
    When the shopper adds "Mug" with no quantity
    Then the shopper sees "Cart is full" with status 409
    And the browser keeps its stored cart

  @REQ-07
  Scenario: Change a quantity up to the stock
    Given the stored cart has 2 "Mug"
    When the shopper sets the quantity of "Mug" to "5"
    Then the browser stores "Mug" with quantity 5
    And the cart total is "47.50 EUR"

  @REQ-08
  Scenario Outline: Reject an invalid quantity
    Given the stored cart has 2 "Mug"
    When the shopper sets the quantity of "Mug" to "<value>"
    Then the shopper sees "Enter a whole number of 1 or more" with status 400
    And the browser keeps its stored cart

    Examples:
      | value |
      | -1    |
      | 1.5   |
      | abc   |

  @REQ-08
  Scenario: Reject an add with quantity 0
    Given the stored cart is empty
    When the shopper adds "Mug" with quantity 0
    Then the shopper sees "Enter a whole number of 1 or more" with status 400
    And the browser keeps its stored cart

  @REQ-23
  Scenario: Set a quantity to 0
    Given the stored cart has 2 "Mug"
    And the stored cart has 1 "Pan"
    When the shopper sets the quantity of "Mug" to "0"
    Then the browser stores only "Pan" with quantity 1

  @REQ-09 @REQ-10
  Scenario: Remove the last product
    Given the stored cart has 1 "Mug"
    When the shopper removes "Mug"
    Then the cart message is "Your cart is empty"
    And the cart total is "0.00 EUR"

  @REQ-14 @REQ-15
  Scenario Outline: Reject a quantity above the stock
    Given the stored cart has 4 "Mug"
    When the shopper <action>
    Then the shopper sees "Only 5 available" with status 409
    And the browser keeps its stored cart

    Examples:
      | action                            |
      | adds "Mug" with quantity 2        |
      | sets the quantity of "Mug" to "6" |

  @REQ-19
  Scenario: The data source fails during a change
    Given the stored cart has 2 "Mug"
    And the data source gives no answer
    When the shopper sets the quantity of "Mug" to "3"
    Then the shopper sees "Cart not changed. Try again" with status 503
    And the browser keeps its stored cart
